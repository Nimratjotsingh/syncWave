# SyncWave website & admin

Marketing site for the SyncWave watch-party app, with a database-backed admin
panel. Zero dependencies: Node's built-in HTTP server and SQLite (`node:sqlite`,
Node 22.5+; developed on Node 24).

## Run

```bash
cd website
PORT=4300 node server.mjs        # http://127.0.0.1:4300
```

Landing page: `/` · Admin: `/admin`

The admin password comes from `ADMIN_PASSWORD`. If it is not set, the
development password is `syncwave-admin` and the server prints a warning. Always
set it outside local development. Copy `.env.example` for the full set of
variables, including the app backend connection used by the console.

```bash
ADMIN_PASSWORD='choose-something-long' PORT=4300 node server.mjs
```

## App console (users, rooms, reports, analytics)

The console talks to the SyncWave API, so start the backend on port 4000 first:

```bash
cd backend
ADMIN_EMAILS=demo@syncwave.app PORT=4000 npm run dev
```

`ADMIN_EMAILS` (comma separated) promotes those accounts to `role: admin` on
startup; development defaults to the demo account, so `demo@syncwave.app` is an
admin locally. The website logs in with `SYNCWAVE_ADMIN_EMAIL` /
`SYNCWAVE_ADMIN_PASSWORD` (defaults: the demo account) and proxies admin calls
server-side — those credentials and the bearer token never reach the browser.

Console sections:

- **Dashboard** — real analytics: users (total, online, active this week), rooms
  (total, live, created today), messages today, open reports, a 14-day
  users/rooms chart, live-room breakdowns by category / playback provider /
  privacy, newest users and live rooms. If the backend is off, it shows a clear
  offline notice and site management still works.
- **Users** — search by username/name/email, promote or demote admins, suspend
  and restore accounts. Suspension revokes every session immediately; the
  signed-in operator cannot change their own role or suspend themselves.
- **Rooms** — filter live/ended/all, search by name or room code, see owner,
  members, privacy, playback state, and end a live room (broadcasts
  `room:ended`, so participants are told the room closed).
- **Reports** — room reports with open/reviewing/resolved/dismissed workflow and
  resolve/dismiss actions.
- **Audit log** — every recorded admin action (role changes, suspensions and
  restores, room endings, report updates) plus site management actions, newest
  first with the acting admin. Backend entries live in MongoDB; the API exposes
  `GET /api/admin/audit` (proxied as `/api/console/audit`).

The proxy exposes only the whitelisted console routes under `/api/console/*`,
requires the website admin session, and requires the `x-sw-admin: 1` header for
mutations.

## What the admin can edit

Every public string, link and image on the landing page is stored as one JSON
document in `data/site.db` (table `content`, row 1) and edited from `/admin`:

- Hero: eyebrow, headline, highlight line, copy, CTAs, chips, hero image,
  floating cards
- Brand name/mark/tagline and top navigation
- Stats strip, feature cards, glimpses (screens + captions), how-it-works steps,
  specs table, FAQ
- Closing CTA, footer copy and the credit line (defaults to
  **Built by Nimratjot Singh**)
- Site settings: title, meta description, theme accent colours, contact email,
  maintenance mode and message

Management tools: dashboard KPIs (page views, inbox), contact-form inbox with
read/delete/reply, activity log, image upload, JSON export, sign-out.

## Storage & files

- `data/site.db` — content, sessions, messages, visits, activity (git-ignore this)
- `public/uploads/` — images uploaded from the admin
- `public/images/` — the generated hero and app glimpses
- `defaults.mjs` — fallback content and the seed for a fresh database

## Notes

- Sessions are HttpOnly, SameSite=Strict cookies, valid for 12 hours.
  Mutations also require the `x-sw-admin: 1` header, so cross-site form posts
  cannot change content.
- Login is rate-limited to 5 attempts per minute per address.
- This is a Node server, so it is not deployable to Cloudflare Workers/Sites as
  is. Host it on any Node runtime (a VPS, Railway, Render, Fly) with a persistent
  volume for `data/` and `public/uploads/`.
