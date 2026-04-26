# FarmRPG Notification Service

Local-first service that polls FarmRPG state and sends Web Push notifications.

## Current v0 scope

- Single-user bootstrap (data model prepared for multi-user)
- Kitchen polling target
- Event detection for:
  - meal ready (active -> inactive)
  - meal timer moved earlier (cross-device action impact)
- Web Push subscription register/unregister
- Local browser setup page with service worker (`/`)
- Test notification endpoint

## Quick start

1. Install dependencies:

```bash
npm install
```

2. Copy env file and set required values:

```bash
cp .env.template .env
```

Required for real polling and push:

- `DATABASE_URL`
- `FARMRPG_SESSION_COOKIE`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`

Initialize database schema via Prisma:

```bash
npm run prisma:generate
npm run prisma:push
```

Optional polling cadence controls:

- `POLL_CRON` (default `*/1 * * * *`)
- `POLL_RANDOM_DELAY_MS` max random jitter per cron tick in milliseconds (default `0`)

3. Generate VAPID keys once (optional helper):

```bash
node -e "import webpush from 'web-push'; console.log(webpush.generateVAPIDKeys())"
```

4. Run API and worker in separate terminals:

```bash
npm run dev:api
npm run dev:worker
```

5. Open the setup page in your phone or desktop browser:

```bash
http://localhost:8787/
```

Use:

- `Subscribe` to register this browser/device.
- `Send Test Push` to verify push delivery.
- `Toggle Kitchen Target` to quickly enable/disable kitchen polling notifications.

6. Open the debug dashboard for manual FarmRPG request testing:

```bash
http://localhost:8787/debug
```

This dashboard lets you:

- Enter session/auth details.
- Adjust URL/path/method/headers/body/timeout.
- Trigger a server-side fetch.
- Inspect status, headers, and raw response body in browser.

## API endpoints

- `GET /health`
- `GET /push/public-key`
- `POST /subscriptions/register`
- `POST /subscriptions/unregister`
- `GET /targets`
- `POST /targets/kitchen`
- `POST /notifications/test`
- `GET /debug`
- `POST /debug/fetch`

## Notes on deployment

- Vercel can host API routes, but long-running polling workers are better on an always-on host (Fly, Render, Railway, VPS, home server).
- For scale, keep API and worker as separate processes and move SQLite to Postgres.

## Dev checks

```bash
npm run typecheck
npm test
```

Parser fixture coverage now includes JSON and HTML kitchen payload samples in `src/test/fixtures`.
