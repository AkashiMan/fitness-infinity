# Deploy Fitness Infinity

The website is hosted on GoDaddy shared hosting at `https://fitness-infinity.com`. The Nest API runs on a separate always-on Node host. Its address is `[API HOST URL - GYM TO FILL IN]`. Do not upload `.env` or `SUPABASE_SECRET_KEY`. This folder does not deploy, upload, or change DNS.

## 1. Build the site

On a machine that has the repo, set the API address, then build. `VITE_API_URL` is copied into the website files at build time. An empty value keeps local `/api`.

```text
VITE_API_URL=https://[API HOST]
```

```text
npm run build
```

That compiles the API and writes the site to `apps/web/dist`.

## 2. Upload the site to GoDaddy

Upload the **contents** of `apps/web/dist` into `public_html`, plus `deploy/public_html.htaccess` renamed to `.htaccess` in that same folder.

Before upload, edit the CSP line in that file and replace `API-HOST-GYM-TO-FILL-IN` with the real API host, without a path. Leave the policy as `Content-Security-Policy-Report-Only` until the checklist says to enforce it.

Do not upload `.env`, `.env.production.example`, `SUPABASE_SECRET_KEY`, or the database password.

The `.htaccess` file sends a refresh of `/login`, `/register`, and the other app routes to `index.html`. It also redirects `http` and `www.fitness-infinity.com` to `https://fitness-infinity.com`. If GoDaddy already forces HTTPS and the rule loops, turn on the panel's HTTPS redirect and remove the `HTTPS` rewrite.

## 3. API host

Copy `.env.example` onto the API host and fill it there. Then set the production values from `.env.production.example`:

- `VITE_API_URL` is only for the website build. The API does not read it.
- `CORS_ORIGIN=https://fitness-infinity.com`
- Add `,https://www.fitness-infinity.com` only if `www` is not redirected to the main name.
- `TRUST_PROXY=1` when a proxy in front of the API sets `X-Forwarded-For`.
- `API_HOST=0.0.0.0` on the platform host so it accepts connections. Leave it unset on a machine that should stay on `127.0.0.1`.
- `SITE_BUCKET=site-images`
- Leave `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `SMTP_SECURE` empty. Supabase's mailer sends the signup code until a mailbox is chosen.

Set the proxy body limit to at least 5 MB. Site image uploads are rejected above that size. On nginx that is `client_max_body_size 6m;`.

### systemd

Edit the paths in `deploy/fitness-infinity-api.service` if the repo is not in `/opt/fitness-infinity`, then:

```text
sudo cp deploy/fitness-infinity-api.service /etc/systemd/system/
sudo systemctl enable --now fitness-infinity-api
```

The unit runs `node dist/main.js` from `apps/api`.

### Platform start command

When the host asks for a start command instead of systemd, build the API and run:

```text
node apps/api/dist/main.js
```

Set `API_HOST=0.0.0.0` and the platform's `API_PORT` in the host's environment. The working directory is the repo root.

Check `GET /api/health`. It returns `{ "ok": true }` and does not read the database.

The same process runs the unpaid-hold expiry job every minute. It is not a separate operating-system cron entry. If the process stops, that job stops.

## 4. Supabase

In Authentication URL configuration:

- Site URL: `https://fitness-infinity.com`
- Redirect URLs: `https://fitness-infinity.com/**`

Confirm the `site-images` bucket is public. The website loads those pictures by their public URL. A read policy for that bucket:

```sql
create policy "public read site images"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'site-images');
```

Run that in the Supabase SQL editor only if the pictures do not load. Do not put payment proofs in `site-images`.

## Pre-launch checklist

- HTTPS works on `https://fitness-infinity.com` and on the API host. The attendance scanner needs https. `http://localhost` is enough while developing. The camera is allowed only for this site (`Permissions-Policy: camera=(self)`).
- Refresh works on `/login` and `/register`.
- `GET /api/health` returns ok.
- `CORS_ORIGIN` and `TRUST_PROXY` match the live names.
- From a phone on mobile data: login works, registration with the email code works, an image upload works, and a booking works.
- The browser console has no CSP errors. Then change `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `.htaccess`.
- The API process is still running, so the hold-expiry job is running.
- Payment proofs are moved to a private bucket before real members use the site.
