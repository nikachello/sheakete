# Telegram notifications

The shop sends two kinds of messages to one Telegram chat:

- **New request**: as soon as a customer submits the form. The message has the name, phone, product, price, what is known about the number (earlier delivered and returned parcels, blacklist) and a link that opens the request on the call screen.
- **Morning summary**: once a day. Yesterday's leads, confirmations, deliveries, refusals and revenue, then what needs doing today: calls, parcels to ship, parcels out too long, money the courier holds, low stock.

## Environment variables

Both messages use the same two server-only variables:

- `TELEGRAM_BOT_TOKEN`: the token of a bot created with @BotFather.
- `TELEGRAM_CHAT_ID`: the chat (or group) the bot writes to.

Without them nothing is sent and nothing fails. `NEXT_PUBLIC_SITE_URL` (already used by the site) decides the links in the messages.

## Scheduling the morning summary

The summary is sent when a scheduler calls:

```
GET https://YOUR-SITE/api/internal/daily-summary
Authorization: Bearer YOUR_CRON_SECRET
```

Use the same scheduler and the same `CRON_SECRET` as the Meta retries job (see `meta-tracking-setup.md`). In cron-job.org create a second job, set it to once a day at the hour you start work (for example 09:00 Asia/Tbilisi), and add the `Authorization` header. The response is `{"sent": true}` and contains no shop data. `401` means the header is wrong, `{"sent": false, "reason": "telegram-not-configured"}` means the two variables above are missing, `502` means Telegram refused the message.
