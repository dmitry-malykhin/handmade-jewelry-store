# Redis: общий rate limiting и кэш каталога

Issue: #83. Код: `apps/api/src/cache/`, `apps/api/src/app.module.ts` (ThrottlerModule). Terraform: `infrastructure/modules/cache/`.

## Что даёт Redis

- **Rate limiting на всех экземплярах API.** Без Redis каждый экземпляр считает запросы сам, и при N машинах лимит фактически умножается на N.
- **Кэш публичного каталога:**

  | Ответ | TTL |
  | --- | --- |
  | `GET /api/products` (по параметрам запроса) | 5 минут |
  | `GET /api/products/:slug` | 10 минут |
  | `GET /api/categories` | 30 минут |

- Любая запись в каталог (товар, остаток, статус, массовые действия, категория, модерация отзыва, новый отзыв) увеличивает `catalog:version`. Все старые записи кэша сразу становятся недостижимыми, поэтому TTL ограничивает устаревание только на случай пропущенной инвалидации.

## Без Redis

`REDIS_URL` не задан: rate limiting в памяти, кэша нет. Поведение такое же, как до #83. Для одной машины этого достаточно.

## Если Redis упал

API не падает. Пока соединение не восстановлено, чтение каталога идёт напрямую в Postgres; в логах один раз пишется `redis.error`, при восстановлении `redis.reconnected`. Клиент ioredis не копит команды в очереди (`enableOfflineQueue: false`), поэтому запросы не зависают.

Rate limiting на время аварии считает запросы в памяти каждого экземпляра (`throttler.shared_storage_failed` в логах, при восстановлении `throttler.shared_storage_recovered`). Лимиты на время аварии мягче при нескольких машинах, но API и `/health` работают.

## Локально

```bash
docker compose up -d redis
# apps/api/.env
REDIS_URL=redis://localhost:6379
```

## Fly.io (сейчас, до выручки)

Upstash Redis через Fly, есть бесплатный уровень:

```bash
flyctl redis create            # выбрать регион, где стоит API
flyctl redis status <name>     # показывает Private URL
flyctl secrets set --app <api-app> REDIS_URL="<Private URL>"
```

Нужно, только когда API работает на нескольких машинах. Пока машина одна, можно не включать.

## AWS (после выручки)

В `terraform.tfvars`:

```hcl
enable_redis    = true
redis_node_type = "cache.t4g.micro"   # около $12 в месяц
```

После `terraform apply`:

- создаётся ElastiCache Redis 7.1: один узел в приватных подсетях, доступ только из группы безопасности ECS, TLS и AUTH-токен;
- в Secrets Manager появляется `<project>/redis-url` (`rediss://...`);
- ECS-задача получает его как `REDIS_URL`.

Чтобы выключить, поставьте `enable_redis = false` и выполните `terraform apply`. `REDIS_URL` пропадёт из задачи, и API вернётся в режим без Redis.

## Проверка

CI-смоук (`API smoke (Postgres)`) поднимает Redis и после прогона проверяет, что в нём есть ключи кэша каталога и счётчики rate limiter. Если API тихо откатился в режим без Redis, проверка падает.
