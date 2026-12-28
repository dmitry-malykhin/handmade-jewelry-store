# AWS ECR Setup — Container Registry

ECR repository для NestJS API Docker image. CI пушит в него через GitHub OIDC роль, без access keys (#823).

**Время настройки:** ~15 минут (Console) или ~1 минута (скрипт)
**Стоимость:** ~$2/mo (storage для последних 30 images)
**Результат:** Private ECR repository, lifecycle policy, image-scanning-on-push enabled
**Issue:** #81

---

## Зачем нужно

`.github/workflows/deploy-production.yml` уже умеет push images в ECR при merge в main. Эта задача создаёт **сами AWS-ресурсы**, на которые workflow ссылается:

| Без ECR | С ECR |
|---|---|
| ECS Fargate не может запустить контейнер (нет registry) | ECS pulls fresh image из ECR при каждом deploy |
| Docker Hub free tier — 100 pulls/6h, может block prod | Unlimited pulls в той же AWS region (бесплатно по traffic) |
| Image scanning — отдельная интеграция | ECR auto-scan on push, vulnerabilities в Console |
| Storage cost не контролируется | Lifecycle policy auto-cleanup старых images |

## Что создаётся

| Ресурс | Назначение |
|---|---|
| **ECR repository** `handmade-jewelry-api` | Private, encrypted (AES256), `IMMUTABLE` tags (нельзя overwrite published image) |
| **Image scanning on push** | Auto-scan на CVE при каждом push (free) |
| **Lifecycle policy** | Untagged → expire after 7 days; SHA-tagged → keep last 30 |

**НЕ создаётся в этой задаче:**
- ❌ ECS cluster / service / task definition — это #82
- ❌ ALB — также #82
- ❌ IAM user и access keys для CI. Доступ CI даёт OIDC роль из [`infrastructure/modules/deploy-iam`](../../infrastructure/modules/deploy-iam/), см. секцию «Доступ CI» ниже

---

## До того как начнёшь

- [ ] AWS account готов, region us-east-1 (или твой)
- [ ] AWS CLI v2 установлен
- [ ] IAM user/role с `AdministratorAccess` для bootstrap (после первого запуска можно урезать)
- [ ] У тебя есть admin-доступ к GitHub repo для добавления Secrets

---

## Путь A — Скрипт (1 минута)

```bash
./infra/aws/setup-ecr.sh
```

Скрипт создаёт repository и lifecycle policy. Ключей он не печатает и не создаёт.

После переходи к секции **Доступ CI** ниже.

## Путь B — AWS Console (15 минут)

### Шаг 1 — Create ECR repository

1. **Amazon ECR** → **Repositories** → **Create**
2. **Visibility settings:** Private
3. **Repository name:** `handmade-jewelry-api`
4. **Tag immutability:** **Mutable** (Vercel-default)
   ⚠️ Я рекомендую сразу **Immutable** — guarantees что одну и ту же tag никто accidentally overwrite (например `:latest` → race condition при concurrent deploy). Для git SHA tags это безразлично (SHA уникальный), но защищает от ошибок.
5. **Image scan settings:** **Scan on push** — enable (free)
6. **Encryption:** AES-256 (default, free)
7. **Create**
8. Запомни **Repository URI** (типа `123456789.dkr.ecr.us-east-1.amazonaws.com/handmade-jewelry-api`)

### Шаг 2 — Lifecycle policy

1. Открой repository → **Lifecycle policy** tab → **Edit**
2. **JSON view** → paste содержимое [`infra/aws/ecr/lifecycle-policy.json`](../../infra/aws/ecr/lifecycle-policy.json)
3. **Save**

Эффект:
- **Rule 1:** Untagged images expire after 7 days. Защита от build artifacts которые не получили tag (например, build failure после push).
- **Rule 2:** SHA-tagged images keep последние 30. Старые images можно re-build из git если нужно. 30 ≈ один месяц при ~1 deploy/day.

## Доступ CI (GitHub OIDC, без ключей)

Раньше здесь создавался IAM user `handmade-jewelry-store-github-actions` с долгоживущими access keys. Это убрано (#823): утёкший ключ работал бы, пока его не отзовут вручную.

Теперь workflow [`deploy-aws-ecs.yml`](../../.github/workflows/deploy-aws-ecs.yml) получает одночасовые креды через OIDC:

1. Примени [`infrastructure/`](../../infrastructure/) (модуль `deploy-iam` создаёт OIDC provider и роль с правами ECR push + ECS deploy).
2. `tofu output -raw github_actions_deploy_role_arn` → секрет `AWS_DEPLOY_ROLE_ARN` в GitHub environment **production**.
3. Остальные секреты и шаги: [aws-ecs-deploy.md](aws-ecs-deploy.md), Step 1.

Если в аккаунте остался старый IAM user из прежней версии скрипта: удали секреты `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` из GitHub и самого user (см. Cleanup).

---

## Manual push (для testing локально)

```bash
# 1. Login
aws ecr get-login-password --region us-east-1 | \
  docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com

# 2. Build (из repo root)
docker build -f apps/api/Dockerfile -t handmade-jewelry-api:test .

# 3. Tag
docker tag handmade-jewelry-api:test \
  <ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/handmade-jewelry-api:test

# 4. Push
docker push <ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/handmade-jewelry-api:test

# 5. Verify
aws ecr describe-images --repository-name handmade-jewelry-api
# должен показать image с tag "test"
```

---

## Troubleshooting

| Проблема | Причина | Решение |
|---|---|---|
| `RepositoryAlreadyExists` при создании | Repo уже создан | `aws ecr describe-repositories --repository-name handmade-jewelry-api` — если есть, skip Шаг 1 |
| `AccessDenied: ecr:PutImage` в CI | OIDC роль не та или job без `environment: production` | Проверь `AWS_DEPLOY_ROLE_ARN` и что job идёт в environment production (trust policy привязан к нему) |
| Lifecycle не удаляет images | Policy не применена | `aws ecr get-lifecycle-policy --repository-name handmade-jewelry-api` |
| `Unable to push to ECR — request signature mismatch` | Clock skew или wrong region | Проверь system time + AWS_REGION в GitHub Secret |
| `iam:PassRole` denied при ECS deploy | task role / execution role не существуют (нет #76) | Run `setup-networking.sh` из #76 сначала |

---

## Cleanup (для откатов)

```bash
# 1. Delete все images в repo
aws ecr batch-delete-image --repository-name handmade-jewelry-api \
  --image-ids "$(aws ecr list-images --repository-name handmade-jewelry-api --query 'imageIds[*]' | jq -c)"

# 2. Delete repository
aws ecr delete-repository --repository-name handmade-jewelry-api --force

# 3. Если остался legacy IAM user от старой версии скрипта:
aws iam delete-user-policy \
  --user-name handmade-jewelry-store-github-actions \
  --policy-name handmade-jewelry-store-github-actions-policy
aws iam list-access-keys --user-name handmade-jewelry-store-github-actions
aws iam delete-access-key --user-name handmade-jewelry-store-github-actions --access-key-id <KEY_ID>
aws iam delete-user --user-name handmade-jewelry-store-github-actions

# 4. Remove GitHub Secrets (UI only — нет API)
```

---

## Связанные документы

- [docs/runbooks/aws-networking-setup.md](aws-networking-setup.md) — VPC + RDS + IAM roles (#76, нужно ДО #81)
- [docs/runbooks/aws-cloudfront-s3-setup.md](aws-cloudfront-s3-setup.md) — S3 + CDN (#77)
- [`infra/aws/README.md`](../../infra/aws/README.md) — overview всех AWS-related файлов
- [`.github/workflows/deploy-production.yml`](../../.github/workflows/deploy-production.yml) — потребитель этих ECR resources
- Issue #82 — ECS Fargate (зависит от наличия ECR repo + push'нутого image)
