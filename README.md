# Stambusky dancewear orders

Families order studio dancewear for all their dancers in one place; the studio prices it, the family
approves and is billed right away, the family pays (Venmo or PayPal), and the studio sends supplier orders.

**Flow:** draft → submitted → quoted ⇄ changes requested → billed → paid → ordered.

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
| `SALES_TAX_PERCENT` | Sales tax added when an order is sent for approval. Defaults to 9.25 |
| `ANTHROPIC_API_KEY` | Claude API key for **Import paper forms** (admin). Without it the upload button is off |

## Admin

### Import paper forms

Admin → **Import** takes a PDF of scanned paper order forms (up to 4 MB; Vercel's request limit is 4.5 MB). Claude
(`claude-opus-5-5`, in `src/lib/form-extract.ts`) reads each dancer's name, parent email, team and the sizes circled, and
returns JSON checked against this window's catalog. Nothing is imported yet: the review page matches each form to a roster
dancer (exact, likely, or new), matches items and sizes, flags anything unclear, and lets the admin fix or untick it.
**Import** then adds the lines to each family's order, moves draft orders to Needs review, and logs "Imported from a paper form" on the order. Orders already approved or
later are skipped and listed. The PDF itself isn't stored; only what Claude read (`form_imports` table).

Paper forms usually have no parent email, so it's optional. A new dancer goes to the family the review picks: a new
family, an existing one, or (suggested for new dancers sharing a last name) the same new family as another form in the
PDF, so siblings share one order. A parent email that's already on the roster always means that family. A CSV of parent emails
(Roster → Import families from CSV) connects them later: a row whose email isn't on the roster yet attaches to the dancer
with that exact name. Families
without an email show "No email yet" on the Roster (with a "without a parent email" filter) and a notice on their
orders; add the email on the family page later, then the parent can sign in, and Resend for approval / Resend bill
emails them.

Each upload is one Claude API call, billed to the Anthropic account. A rough guide: a 10-page scan is around 20-30K
input tokens plus a few thousand output tokens.

- **Orders**: per-status lists; each order is a "build cart" (edit lines, sizes, prices), send for approval, send bill, mark paid, timeline.
  **New order** starts one for a family on the roster, or adds a new family and starts theirs.
- **Send all for approval** (Orders): prices and emails every order in Needs review at once (optionally also Changes requested),
  after a preview of what goes, what can't yet (missing sizes or colors) and what's held. **Hold** an order (on the order or
  the preview) to leave it out; held orders show "On hold" and have their own tab. Emails go out one at a time after the page returns.
- **Billing**: when a family approves, the order is billed and the bill is emailed with no admin step; the studio alert says if
  the email failed (use **Resend bill**). Billed orders' lines are locked. Orders approved before this worked that way stay "Approved: send bill";
  **Send bills to approved** (Orders, shown only while there are any) bills and emails them all at once.
- **Sales tax**: sending for approval adds 9.25% (`SALES_TAX_PERCENT`) on the subtotal. `total_cents` includes it, so bills,
  Venmo and PayPal amounts do too; `tax_cents` is shown as a separate line to families and in emails. Orders priced before
  tax was added have none until they're sent for approval again.
- **Assign**: add an item to many dancers (required or recommended), optionally with a size.
- **Summary**: item → size → qty totals, CSV exports (size totals, every line).
- **Suppliers**: paid items not yet ordered, per supplier; email the order (HTML table + CSV) or mark ordered; printable sheet.
- **Catalog**: order windows (seasons), items, size runs, per-size price overrides, name/embroidery fees.
- **Roster**: **Add family** by hand (name, parent emails, up to four dancers), CSV import (`first, last, parent email(s), team, parent name`), families, dancers.

PayPal confirms automatically through IPN at `/api/webhooks/paypal-ipn`.

## Tests

`npm test` runs against the local `dancewear_test` database.

### End-to-end (Playwright)

`npm run e2e` drives every workflow in Chromium; `npm run e2e:ui` opens Playwright's UI to watch or debug a run.
First time only: `npx playwright install chromium`.

- It starts its own dev server on port 3200 (build folder `.next-e2e`), so it can run while `npm run dev` is up.
- It uses its own database, `dancewear_e2e` (override with `E2E_DATABASE_URL`; the name must contain `e2e` or `test`).
  Every run creates it if needed, wipes it, migrates and seeds the catalog plus the demo roster.
- Email is never sent: sign-in links are read from the "check your email" page.
- Specs run in order with one worker because they share the database:

| Spec | Covers |
|---|---|
| `01-family-sign-in` | Magic-link sign-in, one-time and expired links, sign-out, rate limit |
| `02-family-profile-and-builder` | New family, add dancer and parent email, drafts, two sizes, colors |
| `03-admin-auth` | Admin login/logout, wrong password, rate limit, nav |
| `04-order-lifecycle` | Build → submit → quote → change request → re-quote → approve (bills itself) → pay page → mark paid → summary and CSVs → supplier ordered |
| `05-admin-assign` | Required and recommended studio items, team select |
| `06-admin-catalog` | Window note, add/edit/hide items, size prices, new season window |
| `07-admin-roster` | CSV import (text and file), search, edit family, studio-started order, note, cancel/reopen |
| `08-admin-suppliers` | Supplier email, new supplier, assigning items to it |
| `09-admin-paper-forms` | Reviewing and importing paper forms (Claude's reading is inserted, not called) |
| `10-admin-add-and-send-all` | Thick/thin zip-ups and both sweatpants, add family, New order, hold, Send all for approval |

Not covered: real emails, InkMonkey email sending (needs Resend), and PayPal's IPN callback (needs PayPal to verify it; `tests/paypal-link.test.ts` covers the logic).

### Recorded walkthroughs

`npm run tours` re-records four captioned videos into `videos/` (about 3 minutes; same test server and fresh database as `npm run e2e`):

| Video | Who | Shows |
|---|---|---|
| `01-admin-season-setup.webm` | Admin, desktop | Pricing items and setting suppliers, size prices, roster CSV import, requiring a team jacket |
| `02-family-journey.webm` | Parent, phone | Magic-link sign-in, ordering for two dancers, approving the prices, paying, paid |
| `03-admin-order-review.webm` | Admin, desktop | Needs review → adjust price → send for approval → change request → resend → bill → mark paid |
| `04-admin-fulfillment.webm` | Admin, desktop | Size totals and CSVs, ordering from InkMonkey and Weissman, orders marked Ordered |

The other person's steps (the family in admin videos, the studio in the family video) happen off camera. The scripts are in `tours/`.
