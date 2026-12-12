# TeeSlot

Tee time booking for golf clubs. One web app that installs on phones (members) and runs on the desk computer (staff tee sheet). Each club has its own link, name, colour and rules, e.g. `/pilikula`.

## What it does (v1)

- **Members**: sign in with mobile number and code, pick a day (booking window set by the club) and a starting hole, add members and guests (guest limit set by the club), see and share bookings on WhatsApp, change players, cancel before the cutoff.
- **Desk staff**: day tee sheet, book for a member (skips window and limits), check in, move, cancel, block times (tournaments, maintenance), guest fee list with "paid" marks.
- **Secretary (admin)**: club name, colour, desk phone, tee times, booking rules, guest fees, paste the member list from Excel, deactivate members.

Not in v1: online payment, ballots, waitlists, no-show penalties, real SMS codes.

## Stack

- Next.js 15 (App Router, server actions), Tailwind CSS
- Postgres on Supabase (Mumbai), accessed only from the server with the `postgres` driver
- Hosted on Cloudflare Workers via `@opennextjs/cloudflare`

## Run locally

```bash
npm install
# create a Postgres database, then:
psql "$DATABASE_URL" -f db/001_init.sql -f db/seed_pilikula.sql -f db/seed_demo_members.sql
cp .env.example .env.local   # fill in DATABASE_URL and SESSION_SECRET
npm run dev                  # http://localhost:3000/pilikula
npm test                     # booking rule tests
```

Demo numbers (test code `123456`): member 9000000001, staff 9000000010, secretary 9000000020.

## Deploy (Cloudflare)

Every push to `main` deploys automatically (`.github/workflows/deploy.yml`). It needs two repository secrets, `CLOUDFLARE_API_TOKEN` (the "Edit Cloudflare Workers" template) and `SUPABASE_DB_PASSWORD`. The workflow finds the database address, sets `DATABASE_URL`, `SESSION_SECRET` and `CRON_SECRET` on the worker, and prints the live address. `.github/workflows/cron.yml` runs the scheduled jobs every 15 minutes with the same secrets.

## Scheduled jobs

Reminders, score nudges, waitlist hand-overs and weekly group bookings run from `GET /api/cron?key=CRON_SECRET`
(`src/app/api/cron/route.ts`). Set the app secret `CRON_SECRET` (`npx wrangler secret put CRON_SECRET`), and the
repository secrets `APP_URL` and `CRON_SECRET`; `.github/workflows/cron.yml` then calls it every 15 minutes.
`APP_URL` is also used for links in WhatsApp messages.

## Sign-in codes

`OTP_MODE=test` accepts the fixed code `123456` for any number on the member list. **Anyone who knows a member's number can sign in as them**, so this is only for trying the pilot. Before members use it, set up MSG91 (DLT registration) and replace `sendCode`/`verifyCode` in `src/lib/otp.ts`.

## Where things are

- `db/` – database schema and seed data
- `src/lib/rules.ts` – all booking rules (pure, tested in `tests/`)
- `src/lib/actions.ts` – every change to data (sign in, book, cancel, staff and admin actions)
- `src/lib/data.ts` – reads
- `src/app/[club]/` – screens: book, bookings, staff (tee sheet), admin
