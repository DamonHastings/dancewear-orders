# Stambusky dancewear orders

Families order studio dancewear for all their dancers in one place; the studio prices it, the family
approves, the studio bills, the family pays (Venmo or PayPal), and the studio sends supplier orders.

**Flow:** draft → submitted → quoted ⇄ changes requested → approved → billed → paid → ordered.

## Local setup

```bash
createdb dancewear && createdb dancewear_test
npm install
npm run db:migrate      # applies db/migrations
npm run db:reset        # seeds suppliers, the "Fall 2026" window with the paper-form catalog, and a demo roster
npm run dev -- --port 3100
```

Without Resend configured, emails (including sign-in links) are printed to the server log.

## Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres (Neon in production) |
| `NEXT_PUBLIC_SITE_URL` | e.g. `https://orders.teampoprocks.com` (used in emails and PayPal return URLs) |
| `NEXT_PUBLIC_ORG_NAME` | Defaults to "Stambusky Studios" |
| `ADMIN_PASSWORD`, `SESSION_SECRET` | Admin login and cookie signing (SESSION_SECRET: long random string) |
| `VENMO_HANDLE`, `PAYPAL_EMAIL` | Payment options; `PAYMENT_METHODS=venmo_manual,paypal_link` sets order (first = preferred) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | Email (required for sign-in in production) |
| `STUDIO_NOTIFY_EMAIL` | Comma list of studio addresses for new-order / change / payment alerts |

## Admin

- **Orders**: per-status lists; each order is a "build cart" (edit lines, sizes, prices), send for approval, send bill, mark paid, timeline.
- **Assign**: add an item to many dancers (required or recommended), optionally with a size.
- **Summary**: item → size → qty totals, CSV exports (size totals, every line).
- **Suppliers**: paid items not yet ordered, per supplier; email the order (HTML table + CSV) or mark ordered; printable sheet.
- **Catalog**: order windows (seasons), items, size runs, per-size price overrides, name/embroidery fees.
- **Roster**: CSV import (`first, last, parent email(s), team, parent name`), families, dancers.

PayPal confirms automatically through IPN at `/api/webhooks/paypal-ipn`.

## Tests

`npm test` runs against the local `dancewear_test` database.
