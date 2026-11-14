# Fitness Infinity

Gym management app with one shared login and three role workspaces (Admin, Member, Trainer).

- Frontend: React + Vite (`http://127.0.0.1:4173`)
- Backend: NestJS (`/api` proxied to port 3001)
- Database & Auth: Supabase (Postgres + Auth + Storage)
- Schema: Prisma migrations

This is **one website**, not three. After login, `profiles.role` routes you to `/admin`, `/member`, or `/trainer`. Keep using the local origin above so the browser session is shared.

## Setup

1. Copy `.env.example` to `.env` and fill in your **new** Supabase project values.
2. In the Supabase dashboard:
   - Disable email confirmation while developing.
   - Create a Storage bucket named `training-payment-qr` (public read is fine for the QR image).
3. Install and migrate:

```bat
cd /d C:\Users\Nathan\Desktop\fitness-infinity
npm install
npm run db:generate
npm run db:migrate
```

Start the API and the website in two terminals:

```bat
npm run dev:api
npm run dev
```

Open `http://127.0.0.1:4173/`. Start the API first so the website proxy has something to reach.

If `node` is not on PATH, call `"C:\Program Files\nodejs\node.exe"` and `"C:\Program Files\nodejs\npm.cmd"` instead.

## Roles

Registration creates a **member**. Promote staff in the Supabase SQL editor:

```sql
update public.profiles
set role = 'admin'
where email = lower('admin@example.com');

update public.profiles
set role = 'trainer'
where email = lower('trainer@example.com');
```

Assigning `trainer` creates a `trainers` row automatically.

## Booking and payment

- Active membership is required to book.
- Slots are 60 minutes inside trainer availability (Asia/Manila).
- A booking is held 15 minutes as awaiting payment.
- One unpaid/unverified hold per member.
- Member submits a QR transfer reference; Admin verifies or rejects.
- Trainer can approve only verified paid sessions.
- Cancel ≥ 24 hours before start: full refund queued. Later: non-refundable.
- No-show after an elapsed approved session: 25% refund queued.
- Refunds are paid outside the app; Admin marks them sent.
- Unpaid holds expire every minute (NestJS cron) and on booking checks.

Default session fee is ₱500 until Admin changes it and uploads the gym QR.

## Theme

Colors are fixed in the stylesheet. Light and Dark only switch the color scheme.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev:api` | Nest API on port 3001 |
| `npm run dev` | Admin, member, and trainer website |
| `npm test` | Booking rule unit tests |
| `npm run db:migrate` | Apply Prisma migrations |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:status` | Migration status |

Re-enable Supabase email confirmation before production. Never put the service-role key in `apps/web`.
