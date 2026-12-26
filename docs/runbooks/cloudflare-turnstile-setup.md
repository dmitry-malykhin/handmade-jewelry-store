# Cloudflare Turnstile на форме обратной связи

Issue: #577. Код: `apps/api/src/common/security/turnstile/`, `apps/web/src/app/[locale]/contact/_components/contact-form.tsx`.

## Зачем

Honeypot и лимит 3 сообщения в минуту (#548) отсекают простых ботов. Turnstile добавляет невидимую или однокликовую проверку против ботов, которые обходят и то, и другое. Бесплатно, без рекламных cookie.

## Как работает

- Пока ключи не заданы, ничего не меняется: виджет не показывается, API не требует токен.
- Веб показывает виджет, если задан `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Токен уходит в теле запроса как `turnstileToken`.
- API проверяет токен через `siteverify`, если задан `TURNSTILE_SECRET_KEY`. Неверный или отсутствующий токен даёт 403. Токен с чужого виджета (другой `action`) тоже 403.
- Если Cloudflare не отвечает (5xx, таймаут 5 секунд), запрос пропускается, а в Sentry уходит предупреждение `turnstile.event=unavailable`. Honeypot и лимит при этом продолжают работать.

## Подключение (делает владелец аккаунта Cloudflare)

1. Cloudflare Dashboard → Turnstile → Add widget.
   - Hostnames: домен витрины и, при необходимости, домен Vercel.
   - Widget mode: Managed.
2. Скопировать Site Key и Secret Key.
3. **Сначала веб.** В Vercel (Production и Preview) добавить `NEXT_PUBLIC_TURNSTILE_SITE_KEY` и сделать redeploy. Убедиться, что на `/contact` появился виджет.
4. **Потом API.**

   ```bash
   flyctl secrets set --app <api-app> TURNSTILE_SECRET_KEY="<secret key>"
   ```

Если перепутать порядок, API будет требовать токен, которого веб ещё не отправляет, и каждое сообщение получит 403.

## Отключение

`flyctl secrets unset --app <api-app> TURNSTILE_SECRET_KEY`, затем убрать ключ сайта из Vercel.

## Тестовые ключи Cloudflare

| Назначение | Site key | Secret key |
| --- | --- | --- |
| Всегда проходит | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| Всегда блокирует | `2x00000000000000000000AB` | `2x0000000000000000000000000000000AA` |

## Приватность

Turnstile указан в реестре cookie (`apps/web/src/lib/legal/cookie-registry.ts`) как необходимая технология и виден на странице `/cookies`. Cloudflare не ставит отслеживающие cookie, проверка работает только на странице контактов.
