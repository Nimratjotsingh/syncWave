# SyncWave

Watch and listen together. SyncWave is a React Native app plus a Node/TypeScript
backend for public and private watch rooms: synchronised YouTube playback, live
chat, reactions, a collaborative voting queue, a floating mini-player, an in-app
browser with a cooperative media adapter, and WebRTC voice signaling.

No YouTube (or other OTT) API key is required. Playback runs in YouTube's own
embedded player; discovery uses public catalog endpoints and a fallback parser on
the backend. Nothing downloads, proxies, records or bypasses DRM, and no third
party stream is ever extracted.

## Repository layout

```
backend/   Express + Mongoose + Socket.IO API (TypeScript)
website/   Marketing site and content admin panel (served by the API)
mobile/    Expo SDK 58 / React Native app (TypeScript, Liquid Glass UI)
docker/    docker-compose stack and nginx reverse proxy
docs/      Architecture, API, socket events, database, deployment, voice, mobile
```

The API, the website and its admin panel run in **one Node process on one
port**. There is no separate website server to start.

## Features

- Email/password auth with rotating refresh tokens, sessions list, revoke-all,
  password reset and email verification (console mailer in development).
- Friends: requests, accept/decline/cancel, remove, block/unblock, search.
- Direct and group chats with pagination, replies, edits, deletes, reactions,
  read/delivered receipts, typing indicators, attachments, mute/pin/archive.
- Watch rooms: public/friends/invite/private, codes, discovery with filters,
  host transfer, moderators, kick/ban, room lock, participant limits, reports.
- Server-authoritative playback sync: state + position + rate + revision, late
  joiners get a fresh snapshot, clients correct drift within ~1.5s.
- Collaborative queue with votes, reorder, play-next and queue state.
- Ephemeral floating reactions, room presence, typing indicators.
- In-app browser with bookmarks/history, injected HTML5 media bridge, and an
  honest capability banner when a page cannot be synced.
- Mini-player: floats across the app, controls the room's playback, expands back
  into the room.
- Voice rooms: peer-to-peer WebRTC signaling, microphones start muted.
- Liquid Glass design system: layered blur, tint, sheen and hairline borders;
  light and dark themes; blur can be disabled for older devices.

## Quick start

Prerequisites: Node 22.13+, npm 10+, MongoDB 6+ (local or Atlas), and optionally
Redis. For the mobile app: Node 22.13+, the Expo Go app (or a development build),
and an Android emulator / iOS simulator / physical device.

### 1. API + website (one command)

From the repository root:

```bash
npm run setup               # installs the backend dependencies
cp backend/.env.example backend/.env   # replace the secrets
npm run dev                 # http://localhost:4000
```

That one server gives you:

- website: `http://localhost:4000/`
- admin panel: `http://localhost:4000/admin` (password from `ADMIN_PASSWORD`)
- API and Socket.IO: `http://localhost:4000/api/...`, `/socket.io`
- health check: `http://localhost:4000/health`

MongoDB must be reachable at `MONGODB_URI` (default
`mongodb://127.0.0.1:27017/syncwave`). Redis is optional; without `REDIS_URL`
the app uses an in-process cache adapter (fine for one instance, not for a
cluster). Set `SERVE_SITE=false` in `backend/.env` to run the API alone.

The website files still run by themselves if needed:
`cd website && node server.mjs` (default port 4300).

Docker alternative (API, website, MongoDB, Redis and nginx):

```bash
cp backend/.env.example backend/.env    # replace JWT secrets and ADMIN_PASSWORD
docker compose -f docker/docker-compose.yml up --build
# Site, admin and API: http://localhost:8080 (nginx) or http://localhost:4000
```

### 2. Mobile

```bash
cd mobile
npm install
# Point the app at your machine's LAN IP when using a physical device:
echo 'EXPO_PUBLIC_API_URL=http://192.168.1.20:4000' > .env
npx expo start
```

`127.0.0.1` works for the iOS simulator and is translated to `10.0.2.2` for the
Android emulator. A physical device needs the computer's LAN address.

### Checks

```bash
npm run typecheck           # backend + website types
cd backend && npm run test:unit
cd mobile && npm run typecheck
```

## Playback without keys

1. The backend resolves a pasted link or search query. It tries configured
   Piped/Invidious instances (`YOUTUBE_CATALOG_URLS`), then falls back to parsing
   YouTube's public search/trending data, then oEmbed metadata.
2. The app plays the result through the official IFrame Player inside a WebView.
3. Playback commands and positions are tracked by the server; clients derive the
   live position from the snapshot and correct drift.

If a video owner disables embedding, YouTube returns a player error and the UI
offers "Open on YouTube". That is a platform restriction, not a bug.

## Status

Verified in this workspace: backend TypeScript build/typecheck and the backend
unit test suite; mobile TypeScript typecheck. Not verified here: running the
mobile app on a device, two-device sync behaviour, WebRTC audio (needs a native
development build), and any visual review of the glass UI. See
`docs/MOBILE.md` for what each platform needs.
