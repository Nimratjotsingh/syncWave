# Socket.IO

The client connects to the API origin with the access token in the handshake:

```ts
io(API_ORIGIN, { auth: { token: accessToken }, transports: ['websocket'] });
```

Acknowledged requests use the shape:

```json
{ "ok": true, "data": {} }
{ "ok": false, "error": { "code": "FORBIDDEN", "message": "…" } }
```

The app's wrapper (`mobile/src/realtime/socket.ts`) adds a client timeout and
rejects on either transport failure or `ok: false`. Events marked *broadcast*
are pushed to everyone (including the sender where noted); they are not
acknowledgements.

## Chat

| Direction | Event | Payload |
| --- | --- | --- |
| → | `message:send` | `{ conversationId, content?, messageType?, mediaUrl?, replyToId?, clientId? }` |
| → | `message:delivered` | `{ conversationId }` |
| → | `message:read` | `{ conversationId }` |
| → | `message:edit` | `{ messageId, content }` |
| → | `message:delete` | `{ messageId, scope }` |
| → | `typing:start` / `typing:stop` | `{ conversationId }` |
| → | `conversation:join` | `{ conversationId }` |
| → | `chat:sync` | — |
| ← | `message:new`, `message:edit`, `message:delete`, `message:reaction`, `message:read` | serialized message / receipt |
| ← | `typing:start`, `typing:stop` | `{ conversationId, userId, username }` |

## Rooms

| Direction | Event | Payload |
| --- | --- | --- |
| → | `room:join` | `{ roomId }` → ack `{ room, playback, serverTime, rejoined }` |
| → | `room:leave` | `{ roomId, keepMembership? }` |
| → | `room:message:send` | `{ roomId, content?, messageType?, mediaUrl?, clientId? }` |
| → | `room:invite` | `{ roomId, userIds }` |
| → | `room:request-sync` | `{ roomId }` |
| → | `room:typing` | `{ roomId }` |
| ← | `room:message` | serialized room message |
| ← | `room:presence` | `{ roomId, userId, online }` |
| ← | `room:member-joined` | `{ roomId, member, participantCount }` |
| ← | `room:member-left` | `{ roomId, userId }` |
| ← | `room:typing` | `{ roomId, userId, username }` |
| ← | `room:updated` | `{ roomId, room }` |
| ← | `room:ended` | `{ roomId }` |

`room:join` is idempotent for members and is what makes a socket part of the
room's broadcast channel. Late joiners receive the authoritative playback
snapshot in the acknowledgement, so they never trust the last chat message for
position.

## Playback

| Direction | Event | Payload |
| --- | --- | --- |
| → | `playback:play` | `{ roomId, position? }` |
| → | `playback:pause` | `{ roomId, position? }` |
| → | `playback:seek` | `{ roomId, position }` |
| → | `playback:speed-change` | `{ roomId, rate }` |
| → | `playback:media-change` | `{ roomId, url? , mediaId? }` |
| → | `playback:request-state` | `{ roomId }` |
| → | `playback:client-position` | `{ roomId, position }` → `{ drift, shouldResync, suggestedPosition, revision, serverTime }` |
| ← | `playback:sync` | full playback snapshot |
| ← | `playback:state-update` | snapshot after a command |
| ← | `playback:media-change` | `{ roomId, media, playback }` |

The server is authoritative. Clients compute the live position as
`position + (now - updatedAt) / 1000 * rate` while playing, compare it with the
player every few seconds, and seek when drift exceeds the threshold (0.75s
server-side, 1.5s in the client). Commands are rate-limited (15 per 5s per
socket).

## Queue

| Direction | Event | Payload |
| --- | --- | --- |
| → | `queue:add` | `{ roomId, url? , mediaId?, title?, thumbnail?, mediaType? }` |
| → | `queue:remove` | `{ roomId, itemId }` |
| → | `queue:vote` | `{ roomId, itemId }` |
| → | `queue:reorder` | `{ roomId, orderedIds }` |
| → | `queue:next` | `{ roomId }` |
| → | `queue:clear` | `{ roomId }` |
| ← | `queue:update` | `{ event, roomId, queue, item?, itemId? }` |
| ← | `queue:next` | `{ roomId }` after the server advanced playback |

Votes are unique per user; ordering is by votes, then insertion time.

## Reactions

| Direction | Event | Payload |
| --- | --- | --- |
| → | `reaction:send` | `{ roomId, emoji }` |
| ← | `reaction:new` | `{ roomId, reactionId, emoji, userId, user, createdAt, burst?, burstCount? }` |

Reactions are ephemeral UI: the server broadcasts and stores counters for stats,
it does not persist each floating emoji.

## Voice

| Direction | Event | Payload |
| --- | --- | --- |
| → | `voice:join` | `{ roomId }` → `{ members, muted }` |
| → | `voice:leave` | `{ roomId }` |
| → | `voice:mute` / `voice:unmute` | `{ roomId }` |
| → | `voice:offer` | `{ roomId, targetUserId, sdp }` |
| → | `voice:answer` | `{ roomId, targetUserId, sdp }` |
| → | `voice:ice-candidate` | `{ roomId, targetUserId, candidate }` |
| ← | `voice:participant-joined`, `voice:participant-left` | `{ roomId, member?, members }` |
| ← | `voice:offer`, `voice:answer`, `voice:ice-candidate` | relayed signaling |
| ← | `voice:mute`, `voice:unmute` | `{ roomId, userId }` |

Signaling relays are rate-limited (80 per 10s). Membership is checked against
the room on every relay so a socket cannot signal into a room it never joined.

## Presence and notifications

`user:online`, `user:offline`, `friend:request-responded`,
`notification:new` are emitted to the relevant users. `notification:new` only
carries a type; clients refetch the inbox.

## Reconnection

Sockets reconnect indefinitely with backoff. `room:join` runs again on every
`connect`, and the acknowledgement snapshot re-establishes playback. The server
enables connection state recovery, but the client treats a reconnect as a fresh
join because the queue may have changed.
