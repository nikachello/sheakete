# SMS to customers

The shop texts customers through [smsoffice.ge](https://www.smsoffice.ge/integration/).
Texts are built in `src/lib/sms.ts`; every SMS is sent and logged by
`sendCustomerSms` in `src/services/sms/sms.service.ts`, and written to the
`SmsMessage` table (who, what, when, and whether it went out).

## Environment variables

- `SMSOFFICE_API_KEY`: the key from the smsoffice integration page. Without it
  nothing is sent, nothing is logged, and nothing fails.
- `SMS_SENDER` (optional): the sender name, default `Sheakete`. It must be
  registered and active in the smsoffice sender names section.

## Database

The log table is added by the migration `20261220140000_sms_messages`. Run
`node node_modules/prisma/build/index.js migrate deploy` once against the
production database before adding the key.
