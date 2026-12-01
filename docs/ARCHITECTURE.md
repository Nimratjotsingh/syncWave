# Architecture

```
┌──────────────────────────┐        HTTPS / WSS        ┌────────────────────────────┐
│  React Native (Expo 58)  │ ────────────────────────▶ │  Express API + Socket.IO   │
│  screens, glass UI,      │                           │  auth, chat, rooms,        │
│  WebView players         │ ◀──────────────────────── │  playback, queue, voice    │
└──────────────────────────┘        broadcasts         └───────────┬────────────────┘
        │ WebView: YouTube IFrame embed                            │
        │ (official player, no key)                     ┌───────────┴───────────┐
        └──────────────────────────────────────────┐    │ MongoDB (Mongoose)    │
                                                   │    │ Redis (optional)      │
                                                   │    └───────────────────────┘
                                        public catalog APIs (Piped/Invidious)
                                        + YouTube search HTML fallback + oEmbed
```

## Backend layout

| Path | Responsibility |
| --- | --- |
| `src/config` | env validation, logger, Mongo connection, cache adapter |
| `src/models` | Mongoose schemas, indexes, TTLs |
| `src/middleware` | auth, validation, error envelope, rate limiting |
| `src/services` | domain logic (auth, user, friend, chat, room, queue, reaction, media, playback, presence, notification, storage, mailer) |
| `src/controllers`, `src/routes` | thin HTTP layer over services |
| `src/sockets` | Socket.IO auth, per-domain handlers, presence, reconciliation job |
| `src/jobs` | periodic reconciliation and cleanup |
| `src/validators` | Zod schemas shared by REST and sockets |
| `src/utils` | serializers, API errors, async handler, tokens |

Controllers do not contain business rules. Services own authorisation decisions
(room role, conversation membership, media ownership) so REST and sockets cannot
diverge: a socket command calls the same `roomService.applyPlaybackCommand` that
the REST endpoint calls.

## Authorisation

- Access tokens are short-lived JWTs (`ACCESS_TOKEN_TTL`, default 15m) carrying
  the user id and token family.
- Refresh tokens are opaque random strings. Only their SHA-256 hash is stored,
  grouped into rotation families. Reusing a rotated token revokes the family
  (theft detection). Sign-out-all revokes every family.
- Every room action checks the caller's role (`owner`, `moderator`, `member`)
  before touching playback, queue, settings or moderation.
- Private API responses are not cached publicly; uploads are served read-only.

## Playback synchronisation

The server stores:

```
playbackState:      'playing' | 'paused'
playbackPosition:   seconds at playbackUpdatedAt
playbackUpdatedAt:  epoch ms
playbackRate:       0.25 … 4
playbackRevision:   monotonically incremented per command
```

Clients never trust a rolling broadcast of positions. Instead:

1. A command (`play`, `pause`, `seek`, speed, media change) is validated, applied
   to the room document atomically, and the new snapshot is broadcast with an
   incremented revision.
2. A client computes the expected position as
   `position + (serverNow - updatedAt) / 1000 * rate` while playing.
3. The YouTube embed reports its position every second. Every 5 seconds the
   client compares the two. Beyond 1.5s of drift it seeks locally; it also asks
   the server (`playback:client-position`) when it suspects a clock problem.
4. A server job reconciles rooms every 10 seconds and a join always returns a
   fresh snapshot, so a device that slept for minutes catches up on resume.

This keeps bandwidth constant (no position spam) while staying frame-accurate
enough for conversation. Exact frame lock would require a shared media source
and server-side clock sync, which embedded third-party players do not expose.

## Mobile layout

| Path | Responsibility |
| --- | --- |
| `src/theme` | Liquid Glass tokens, ThemeProvider (light/dark/system, blur toggle) |
| `src/components/glass` | layered glass primitives (surface, buttons, inputs, sheets, tab bar) |
| `src/components` | feature components (player, mini-player, bubbles, queue, reactions) |
| `src/api` | fetch client with single-flight refresh, endpoints, query keys |
| `src/store` | Zustand stores: auth, current room, mini-player |
| `src/realtime` | socket lifecycle and one global event bridge |
| `src/hooks/useRoomSync` | join/leave, snapshot, typed playback commands, minimise |
| `src/features` | YouTube embed HTML, in-app browser media adapter, voice client |
| `src/screens` | auth, main tabs, chat, rooms, media, browser, profile |

Data flow: TanStack Query owns server state; Zustand owns session, room and
mini-player UI state. Socket events land in exactly one place
(`realtime/eventBridge.ts`) and update the query cache or stores. Screens never
register global socket handlers, which prevents duplicated listeners after
navigation.

## Liquid Glass design system

Every surface is composed of four layers inside `GlassSurface`:

1. An ambient gradient + two colour blooms (`ScreenBackground`) — this is what
   the blur actually samples.
2. `BlurView` (Dimezis implementation on Android) or a translucent fallback.
3. A tint wash and a top-left to bottom-right white sheen gradient.
4. A hairline border, brighter on the top edge.

Tokens live in `theme/tokens.ts`; the two themes are designed independently but
share all layout metrics. `blurEnabled` switches the same composition to flat
translucency for low-end devices without changing layout or contrast.

## Keyless media pipeline

`media/providers.ts` tries, in order:

1. Configured Piped/Invidious instances (`YOUTUBE_CATALOG_URLS`) — JSON APIs.
2. The YouTube search/trending HTML with an `ytInitialData` parser.
3. oEmbed for canonical title/author/thumbnail.

Results are cached in the cache adapter (memory or Redis). Playback is always
the official embed; the backend never resolves stream URLs. Any provider that
requires a key is deliberately not integrated.
