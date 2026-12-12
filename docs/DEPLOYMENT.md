# Deployment

## One process, one URL

The API, the marketing site and its admin panel run in one Node process on one
port. `backend/src/server.ts` mounts `website/server.mjs` before its own routes:

| Path | Served by |
| --- | --- |
| `/`, `/admin` | website (landing page, content admin) |
| `/api/auth`, `/api/users`, `/api/rooms`, ... | API |
| `/api/content`, `/api/contact`, `/api/admin/...`, `/api/console/...` | website |
| `/socket.io`, `/health` | API |
| `/uploads` | both (website admin images + API files) |

Set `SERVE_SITE=false` to run the API alone. The website's SQLite file
(`website/data/site.db`) and its uploads folder must be on a persistent disk.

## Push to production

### 1. Put the code on a remote

```bash
git add .
git commit -m "deploy"
git remote add origin <your-repository-url>   # first time only
git push -u origin main
```

### 2. Create the backing services

- MongoDB Atlas cluster, then copy the `mongodb+srv://...` URI.
- Optional but recommended: Redis (needed only for several API instances).

### 3. Deploy the app

Pick one route.

**A. Docker on a VPS (all-in-one)**

```bash
git clone <your-repository-url> syncwave && cd syncwave
cp backend/.env.example backend/.env      # edit every secret
# set NODE_ENV=production, PUBLIC_URL=https://your-domain, CORS_ORIGINS,
# ADMIN_PASSWORD, MONGODB_URI, JWT_* and MAIL_DRIVER=smtp
docker compose -f docker/docker-compose.yml up --build -d
docker compose -f docker/docker-compose.yml logs -f api
```

Put Caddy or nginx with TLS in front of port `8080` and keep the WebSocket
upgrade headers. Then set `PUBLIC_URL=https://your-domain` and restart.

**B. A managed host (Render, Railway, Fly.io)**

Create one web service from the repository:

- build: `npm run setup && npm run build`
- start: `npm start`
- health check path: `/health`
- WebSocket: enabled (Socket.IO needs the upgrade to pass through)

Add the same environment variables, mount a persistent disk at
`website/data` and `website/public/uploads` (or point `UPLOAD_DIR` at a disk),
and set `PUBLIC_URL` to the public HTTPS URL.

**C. Plain VPS without Docker**

```bash
git clone <your-repository-url> syncwave && cd syncwave
npm run setup
cp backend/.env.example backend/.env      # edit every secret
npm run build
cd backend && NODE_ENV=production node dist/server.js
```

Run that last command under systemd (or PM2) with `Restart=always`. MongoDB
must be installed locally or use Atlas.

### 4. Check the deploy

- `https://your-domain/` loads the site.
- `https://your-domain/admin` accepts `ADMIN_PASSWORD`.
- `https://your-domain/health` returns `{ ok: true }`.
- `https://your-domain/api/health` returns `{ success: true }`.
- A watch room connects (WebSocket upgrade works through the proxy).

### 5. Point the mobile app at it

```bash
cd mobile
echo 'EXPO_PUBLIC_API_URL=https://your-domain' > .env
npx expo prebuild        # or eas build --platform android
```

Build with EAS (`eas build`, `eas submit`) or with native tooling. The app
holds no secrets; it only needs the public HTTPS URL.

---

## Backend

### Requirements

- Node 22.13+ (Docker image is `node:24-alpine`).
- MongoDB 6+ (Atlas or self-hosted). Replica set recommended for atomic
  multi-document behaviour under load; the code does not require transactions.
- Optional Redis 7 for the cache, rate-limit counters and the Socket.IO adapter.
  Strongly recommended for more than one API instance.
- TLS termination in front of the API (nginx, a load balancer or a platform
  proxy). WebSocket upgrade must be preserved.

### Environment

Copy `backend/.env.example` and set at minimum:

| Variable | Notes |
| --- | --- |
| `NODE_ENV=production` | refuses default JWT secrets |
| `MONGODB_URI` | `mongodb+srv://…` for Atlas |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `openssl rand -hex 48`, 32+ chars, different values |
| `PUBLIC_URL` | public HTTPS origin; used for uploaded file URLs |
| `CORS_ORIGINS` | comma-separated allowed origins; never `*` in production |
| `REDIS_URL` | enables cache, shared rate limits and the socket adapter |
| `STORAGE_DRIVER` | `disk` (volume), `cloudinary` or `s3` |
| `MAIL_DRIVER` | `resend` + `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` (or `smtp` + `SMTP_URL`) in production |
| `EXPOSE_DEV_TOKENS=false` | must be false in production |
| `YOUTUBE_CATALOG_URLS` | public Piped/Invidious instances; no key |

`GOOGLE_CLIENT_ID` is optional (OAuth client id, not a secret). Leaving it blank
disables Google sign-in; email/password still works.

### Docker Compose

```bash
cp backend/.env.example backend/.env      # replace secrets, set PUBLIC_URL
docker compose -f docker/docker-compose.yml up --build -d
docker compose -f docker/docker-compose.yml logs -f api
```

Services: `mongo` (named volume), `redis` (AOF), `api` (multi-stage image with
the API and the website, non-root user, healthcheck on `/health`), `proxy`
(nginx, WebSocket aware, `/uploads` cached). The image build context is the
repository root.

The site, admin panel and API are exposed on `:4000` and through nginx on
`:8080`. In production put
your own TLS terminator in front of nginx or mount certificates and add a `443`
server block.

### Without Docker

```bash
cd backend
npm ci
npm run build
NODE_ENV=production node dist/server.js
```

Run under a process manager (systemd, PM2, a platform runner) with
`Restart=always`. Ensure `UPLOAD_DIR` points at a persistent volume when using
the disk driver.

### Health and logs

- `GET /health` (also `/api/health`) returns `{ ok: true }`. The Docker
  healthcheck uses it.
- Logs are pino JSON on stdout with request ids. Set `LOG_LEVEL` per environment.
- Never log tokens: the auth service redacts them and dev tokens are only
  returned when `EXPOSE_DEV_TOKENS=true` and `NODE_ENV !== production`.

### Scaling

- Multiple API instances require `REDIS_URL`: the Socket.IO Redis adapter keeps
  rooms and broadcasts consistent, and rate limits become shared.
- Sticky sessions are not required with the WebSocket transport, but keeping
  them helps if a client falls back to polling.
- Uploads must be on shared storage (S3/Cloudinary) when horizontally scaled;
  a local disk volume is per-instance.
- Playback reconciliation runs per instance and is idempotent, so extra
  instances only add redundant (harmless) snapshots.

### Backups

MongoDB is the only source of truth. Schedule `mongodump`/Atlas snapshots; the
Redis cache is disposable. Uploaded files need their own bucket/volume backup.

## Mobile

### Development

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://<LAN-IP>:4000 npx expo start
```

Expo Go is enough for chat, rooms, playback and the browser (all JS-only). It is
**not** enough for WebRTC voice, which needs a native module.

### Development build (voice and native modules)

```bash
npm i -D expo-dev-client
npx expo prebuild
npx expo run:android      # or: eas build --profile development
```

Add `react-native-webrtc` and implement a `VoiceMediaAdapter` for
`VoiceClient.attachMedia()` to enable audio. The signaling, membership, mute and
presence code is already in place.

### Store builds

Use EAS (`eas build`, `eas submit`) or `expo prebuild` + native tooling. Set
`EXPO_PUBLIC_API_URL` to the production HTTPS origin before building. The app
contains no secrets: it only needs the public API URL.

### Checklist before release

- [ ] `JWT_*` secrets rotated, `EXPOSE_DEV_TOKENS=false`.
- [ ] `CORS_ORIGINS` restricted to real origins.
- [ ] HTTPS with valid certificates; WebSocket upgrade tested.
- [ ] MongoDB backed up and indexes created (first boot).
- [ ] SMTP configured and a real password-reset email received.
- [ ] `PUBLIC_URL` correct so uploaded avatars resolve.
- [ ] Redis enabled if running more than one API instance.
- [ ] App icon and splash present; app tested on both platforms.
- [ ] Two-device watch room tested end to end (join, play, seek, drift).
