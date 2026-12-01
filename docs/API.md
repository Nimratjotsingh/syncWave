# REST API

Base path: `/api`. JSON in, JSON out. Authenticated requests send
`Authorization: Bearer <accessToken>`.

Successful response:

```json
{ "success": true, "data": { } }
```

Error response:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [] } }
```

Auth routes return `{ user, accessToken, refreshToken, expiresIn }`. The refresh
token is an opaque rotating secret; store it in the platform keychain only.

Health: `GET /health` and `GET /api/health`.

## Auth `/api/auth`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/register` | `email, password, username, displayName` |
| POST | `/login` | `email, password` |
| POST | `/refresh` | `refreshToken`; rotates the family |
| POST | `/logout` | `{ refreshToken?, allDevices? }` |
| POST | `/google` | `idToken` (only when `GOOGLE_CLIENT_ID` is set) |
| POST | `/forgot-password` | `email`; always succeeds (no account enumeration) |
| POST | `/reset-password` | `token, password`; revokes other sessions |
| POST | `/verify-email` | `token` |
| POST | `/resend-verification` | authenticated |
| GET | `/sessions` | active refresh-token sessions |
| DELETE | `/sessions/:id` | revoke one session |

## Users `/api/users`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/me` | current profile + settings |
| PATCH | `/me` | `displayName, bio, avatar, settings` |
| DELETE | `/me` | `{ password }`; permanently deletes the account |
| GET | `/search?q=` | discovery by username / display name |
| GET | `/:id` | public profile + `relation` |
| POST/DELETE | `/:id/block` | block / unblock |
| GET | `/me/blocked` | blocked accounts |
| POST | `/me/avatar` | multipart `file` |
| GET | `/me/friends` | friends list |
| GET | `/me/friend-requests` | `{ incoming, outgoing }` |
| POST | `/friends/request` | `{ userId, message? }` |
| POST | `/friends/respond` | `{ requestId, action: accept\|reject }` |
| DELETE | `/friends/requests/:requestId` | cancel a sent request |
| DELETE | `/friends/:id` | remove a friend |

## Conversations `/api/conversations`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/` | `?archived=true` |
| POST | `/` | `{ type: private\|group, participantId?, name?, participantIds?, avatar? }` |
| GET | `/:id` | conversation + viewer role |
| PATCH | `/:id` | group name/avatar, add/remove participants |
| DELETE | `/:id` | leave/delete for the viewer |
| GET | `/:id/messages` | `?cursor=&limit=` → `{ items, nextCursor }` |
| POST | `/:id/read` | mark conversation read |
| POST | `/:id/delivered` | mark delivered |
| POST | `/:id/flag` | `{ flag: mute\|archive\|pin }` |

## Messages `/api/messages`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/` | `conversationId, content?, messageType?, mediaUrl?, mediaMeta?, replyToId?, clientId?` |
| PATCH | `/:id` | edit own text message |
| DELETE | `/:id` | `{ scope: me\|everyone }` |
| POST | `/:id/reactions` | `{ emoji }` |
| POST | `/:id/forward` | `{ conversationIds }` |
| POST | `/:id/pin` | `{ pinned }` |
| GET | `/search?q=&conversationId=` | text search |

## Rooms `/api/rooms`

Static routes precede `/:id`.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/` | name, description, category, privacy, maximumParticipants, media |
| GET | `/discover` | `q, category, mediaType, sort, cursor, limit` |
| GET | `/mine` | rooms you belong to |
| GET | `/friends` | rooms your friends are in |
| GET | `/resolve?url=` | keyless media metadata resolution |
| POST | `/join` | `{ code }` |
| GET | `/:id` | room detail |
| POST | `/:id/join` / `/:id/leave` | membership |
| PATCH | `/:id` | host-only settings + `roomPermissions` |
| DELETE | `/:id` | end room |
| POST | `/:id/transfer` | `{ userId }` |
| POST | `/:id/kick` | `{ userId, ban? }` |
| POST | `/:id/unban` | `{ userId }` |
| POST | `/:id/moderator` | `{ userId, moderator }` |
| POST | `/:id/invite` | `{ userIds }` |
| GET/POST | `/:id/messages` | room chat (paginated GET) |
| POST | `/:id/report` | `{ targetUserId?, reason, description? }` |
| GET/POST | `/:id/playback` | snapshot / command (`type: play\|pause\|seek\|speed\|media-change`) |
| GET | `/:id/playback/tick` | reconciliation snapshot |
| GET | `/:id/reactions` | reaction totals |
| POST | `/:id/reactions` | `{ emoji }` |
| GET/POST | `/:id/queue` | list / add |
| DELETE | `/:id/queue` | clear |
| DELETE | `/:id/queue/:itemId` | remove |
| POST | `/:id/queue/:itemId/vote` | toggle vote |
| POST | `/:id/queue/reorder` | `{ orderedIds }` |
| POST | `/:id/queue/next` | advance to the top-voted item |
| POST | `/:id/queue/state` | `{ state: playing\|paused }` |

## Media `/api/media`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/youtube/search?q=&type=&limit=` | local search cache first; `source` says where it came from |
| GET | `/youtube/trending` | trending catalog |
| GET | `/youtube/video/:id` | oEmbed metadata |
| GET | `/history` | watch history |
| POST | `/history` | `{ media, roomId?, position? }` |
| DELETE | `/history` | clear history |
| GET/POST | `/playlists` | list / create (`name, visibility`) |
| GET/DELETE | `/playlists/:id` | detail / delete |
| POST | `/playlists/:id/tracks` | `{ url }` |
| DELETE | `/playlists/:id/tracks/:index` | remove track |

## Notifications `/api/notifications`

`GET /` (paginated), `GET /unread`, `POST /:id/read`, `POST /read-all`,
`DELETE /:id`, `POST /device` (`{ token }`).

## Uploads `/api/uploads`

`POST /` — multipart field `file`. Returns `{ url, name, mime, size }`.
Storage driver: `disk` (default), `cloudinary` or `s3` (optional SDKs).

## Rate limits

Global limits come from `RATE_LIMIT_*`; auth routes use `AUTH_RATE_LIMIT_MAX`.
Socket events have their own token buckets (see `docs/SOCKETS.md`).
