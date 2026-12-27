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

Окно истории Neon на бесплатном тарифе короткое (часы, не дни); точное значение
печатает скрипт репетиции (`history_retention_seconds`). Если инцидент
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

Делает workflow [db-weekly-dump.yml](../../.github/workflows/db-weekly-dump.yml): каждый
понедельник в 03:30 UTC и вручную (Actions → Weekly database dump → Run workflow).

- `pg_dump --format=custom` клиентом PostgreSQL 17, проверка `pg_restore --list`,
  шифрование `gpg` AES256, артефакт хранится 90 дней в GitHub (вне Neon и AWS).
- Включается двумя секретами в environment `production` (Settings → Environments):
  - `DATABASE_URL_DIRECT`: прямой (не pooled) URL production-базы;
  - `DB_DUMP_PASSPHRASE`: длинная случайная фраза. Хранить её ещё и в менеджере паролей:
    без неё дамп не расшифровать.
- Пока секретов нет, workflow завершается зелёным с notice «skipping the dump».

Восстановление из дампа (в пустую базу или новую ветку Neon):

```bash
gh run download <run-id> -n db-dump-<run-id>
gpg --decrypt jewelry-YYYYMMDD.dump.gpg > jewelry.dump
pg_restore --no-owner --no-privileges --dbname "<direct-url-пустой-базы>" jewelry.dump
```

## Журнал репетиций

Восстановление считается рабочим только после репетиции. Повторять раз в квартал и
после смены провайдера базы.

Репетиция Neon одной командой, ничего ставить не нужно (psql не требуется):

```bash
export NEON_API_KEY=...        # Neon Console → Account settings → API keys (или npx neonctl auth)
NEON_PROJECT_ID=<id> scripts/ops/neon-restore-rehearsal.sh
```

Скрипт [neon-restore-rehearsal.sh](../../scripts/ops/neon-restore-rehearsal.sh) создаёт ветку
на момент T-10 минут (сама удалится через 2 часа, если скрипт прервётся), показывает
окно истории тарифа и число товаров/заказов в ветке, поднимает API на порту 4111 против
ветки (без Sentry и без писем), прогоняет `scripts/api-smoke.sh`, удаляет ветку и печатает
готовую строку для таблицы ниже. Основная ветка не затрагивается.

| Дата | Кто | Сценарий | Время до зелёного smoke | Результат |
| --- | --- | --- | --- | --- |
| _ожидает_ | владелец | Neon: ветка на момент T-10 минут, smoke против неё | | |
