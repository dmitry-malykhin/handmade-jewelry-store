# Runbook: резервные копии и восстановление базы

Закрывает [#771](https://github.com/dmitry-malykhin/handmade-jewelry-store/issues/771).
Задача документа: когда что-то удалили или испортили, за 15 минут понять, какой путь
восстановления выбрать и сколько данных потеряем.

## Где живёт продовая база

| Сценарий | База | Чем защищена |
| --- | --- | --- |
| Сейчас (до выручки) | Neon, проект production | История изменений Neon (PITR), restore в ветку |
| После переезда на AWS | RDS PostgreSQL ([`modules/database`](../../infrastructure/modules/database/)) | Автобэкапы 7 дней + PITR, `deletion_protection` в production, финальный снапшот при удалении |

## Целевые показатели

| Показатель | Neon | RDS |
| --- | --- | --- |
| RPO (сколько данных можем потерять) | секунды, в пределах окна истории | до 5 минут (PITR по WAL) |
| RTO (сколько чиним) | 15-30 минут | 30-60 минут (новый инстанс поднимается 10-20 минут) |
| Глубина отката | окно истории тарифа, смотреть в Project settings → Storage → History retention | 7 дней |

Окно истории Neon на бесплатном тарифе короткое (часы, не дни). Если инцидент
замечен позже окна, восстановить нельзя. Поэтому раз в неделю нужен внешний дамп
(раздел «Внешний дамп»).

## Neon: восстановление

**Правило: никогда не восстанавливать сразу поверх production.** Сначала поднимаем
ветку на момент до инцидента, проверяем её, и только потом переключаемся.

1. Зафиксировать время инцидента в UTC (по логам API, Sentry или времени последнего
   «плохого» заказа). Взять момент на 1-2 минуты раньше.
2. Neon Console → проект production → Branches → `main` → **Restore**, либо создать
   новую ветку **from a point in time**: имя `restore-YYYYMMDD-HHMM`, время из шага 1.
   CLI-вариант:
   ```bash
   neonctl branches create --project-id <project-id> \
     --name restore-20261227-1015 --parent main@2026-12-27T10:15:00Z
   ```
3. Взять pooled connection string новой ветки и прогнать smoke против API, который
   смотрит в эту ветку (локально):
   ```bash
   DATABASE_URL=<pooled-url-ветки> pnpm --filter api start:prod &
   API_URL=http://localhost:4000 DATABASE_URL=<direct-url-ветки> scripts/api-smoke.sh
   ```
   Плюс руками: последние заказы на месте, нужные товары на месте.
4. Переключение, один из двух вариантов:
   - **Restore ветки main** в Neon Console (main откатывается на выбранный момент,
     старое состояние сохраняется как backup-ветка). URL не меняется, секреты не трогаем.
   - Либо поменять `DATABASE_URL` в Fly.io на ветку восстановления:
     `flyctl secrets set DATABASE_URL=<pooled-url> -a <api-app>`.
5. Записи, созданные между моментом восстановления и переключением, теряются. Их
   список берём из ветки-бэкапа (`SELECT ... WHERE "createdAt" > '<время>'`) и
   переносим руками, начиная с заказов и платежей. Stripe остаётся источником правды
   по оплатам: сверить по Dashboard.

## RDS: восстановление

1. **Точка во времени (предпочтительно):**
   ```bash
   aws rds restore-db-instance-to-point-in-time \
     --source-db-instance-identifier handmade-jewelry-store-db \
     --target-db-instance-identifier handmade-jewelry-store-db-restore \
     --restore-time 2026-12-27T10:15:00Z \
     --db-subnet-group-name handmade-jewelry-store-db-subnet-group \
     --vpc-security-group-ids <rds-sg-id> --no-publicly-accessible
   aws rds wait db-instance-available --db-instance-identifier handmade-jewelry-store-db-restore
   ```
2. **Из снапшота** (если инстанс удалён, берём финальный снапшот
   `handmade-jewelry-store-db-final-*`):
   ```bash
   aws rds describe-db-snapshots --db-instance-identifier handmade-jewelry-store-db
   aws rds restore-db-instance-from-db-snapshot \
     --db-instance-identifier handmade-jewelry-store-db-restore \
     --db-snapshot-identifier <snapshot-id> \
     --db-subnet-group-name handmade-jewelry-store-db-subnet-group \
     --vpc-security-group-ids <rds-sg-id> --no-publicly-accessible
   ```
3. Обновить секрет `handmade-jewelry-store/db-credentials` (поле `host`) и
   перезапустить сервис: `aws ecs update-service --force-new-deployment ...`.
4. Прогнать `scripts/api-smoke.sh` против ALB.
5. Восстановленный инстанс не управляется Terraform. Либо импортировать его
   (`tofu import module.database.aws_db_instance.this <id>`), либо после проверки
   перелить данные в инстанс из Terraform через `pg_dump`/`pg_restore`.

`deletion_protection` в production не даёт удалить инстанс ни из консоли, ни через
`tofu destroy`. Чтобы действительно удалить: сначала apply с выключенной защитой,
затем удаление. Два шага сделаны специально.

## Внешний дамп (страховка от потери аккаунта и короткого окна Neon)

Раз в неделю, в зашифрованное хранилище вне Neon и AWS:

```bash
pg_dump --format=custom --no-owner "$DATABASE_URL_DIRECT" \
  | gpg --symmetric --cipher-algo AES256 -o jewelry-$(date +%Y%m%d).dump.gpg
```

Проверка дампа: `pg_restore --list <файл>` должен вывести таблицы без ошибок.

## Журнал репетиций

Восстановление считается рабочим только после репетиции. Повторять раз в квартал и
после смены провайдера базы.

| Дата | Кто | Сценарий | Время до зелёного smoke | Результат |
| --- | --- | --- | --- | --- |
| _ожидает_ | владелец | Neon: ветка на момент T-10 минут, smoke против неё | | |
