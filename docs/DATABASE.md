# Database

MongoDB via Mongoose. The app connects with `MONGODB_URI` and lets Mongoose build
indexes on startup. There is no separate migration runner: schema changes are
additive and safe defaults are applied in code.

## Collections

### `users`

Identity and profile: `email` (unique, lower-cased), `username` (unique,
lower-case), `passwordHash` (bcrypt), `displayName`, `bio`, `avatar`,
`emailVerified`, `settings` (theme, notification and privacy preferences),
`blockedUserIds`, `pushTokens`, `lastSeenAt`, `isOnline`.

Settings are embedded because they are always read with the profile and are
small. Blocking is stored on the blocker, which is the only direction that
matters for visibility checks.

### `refreshtokens`

One document per session: `userId`, `tokenHash` (unique, SHA-256 — the raw token
is never stored), `familyId`, `parentId`, `expiresAt`, `revokedAt`,
`replacedByTokenHash`, `userAgent`, `ip`.

A TTL index removes expired documents. Rotation creates a child in the same
family; presenting a revoked parent revokes the whole family.

### `friendrequests`

`from`, `to`, `status` (`pending|accepted|rejected|cancelled`), `message`.
A unique compound index on the pair (`from`,`to`) prevents duplicate pending
requests; ownership checks run in the service layer.

### `conversations`

`type` (`private|group`), `participants[]`, `admins[]`, `groupName`,
`groupAvatar`, `lastMessage`, `mutedBy[]`, `archivedBy[]`, `pinnedBy[]`,
`unreadCounts`.

Private conversations are deduplicated by the sorted participant pair.
`lastMessage` is denormalised so the chat list is one query.

### `messages`

Conversation chat: `conversationId`, `senderId`, `messageType`, `content`,
`mediaUrl`, `mediaMeta`, `replyTo` (embedded snapshot), `reactions[]`,
`deliveredTo[]`, `readBy[]`, `editedAt`, `deletedAt`, `pinned`, `clientId`.

Compound indexes on `(conversationId, createdAt)` power cursor pagination.
`clientId` supports optimistic-send deduplication.

### `roommessages`

Same shape as messages but scoped to a `roomId`. Kept separate so room chat
retention and moderation can be handled independently from private chats.

### `watchrooms`

The core room document:

```
name, description, category, language, thumbnail
ownerId, members[{ userId, role, joinedAt, muted }], moderators[]
privacy, roomCode (unique, short), isLocked, maximumParticipants
currentMedia (embedded snapshot)
playbackState, playbackPosition, playbackUpdatedAt, playbackRate, playbackRevision
roomPermissions { everyoneControls, addPermission, everyoneCanVote, hostOnlyQueueManagement }
bannedUserIds[], invitedUserIds[]
lastActiveAt, endedAt, createdAt
```

`roomCode` has a unique index; `endedAt: null` plus `privacy` and
`lastActiveAt` are indexed for discovery. Playback fields live on the room so a
snapshot read is a single document fetch.

### `roomqueueitems`

`roomId`, `addedBy`, media fields (provider, id, url, title, thumbnail,
duration), `votes` (array of user ids), `position`, `status`
(`queued|playing|played|skipped`). Indexed by `(roomId, status, position)`.
Ranking is votes desc, then createdAt asc.

### `roomreactions`

Aggregated counters per emoji for a room, used for the reaction summary. The
floating emoji themselves are ephemeral broadcasts, not rows.

### `roomreports`

`roomId`, `reporterId`, `targetUserId`, `reason`, `description`, `status`
(`open|reviewing|actioned|dismissed`), `createdAt`. Reads are restricted to the
reporting user's own submissions and internal moderation tooling.

### `notifications`

`userId`, `type`, `title`, `body`, `data` (small routing payload), `isRead`,
`createdAt`. Indexed by `(userId, createdAt)`; unread counts use a partial index
on `isRead: false`.

### `playlists`

`ownerId`, `name`, `description`, `visibility` (`private|friends|public`),
`tracks[]` (media snapshots), optional `roomId` for room-scoped playlists.

### `userwatchhistories`

`userId`, media snapshot, `roomId?`, `playbackPosition`, `watchedAt`. Unique per
`(userId, provider, mediaId)` so re-watching updates rather than duplicates.

## Serialization

Mongoose documents are never returned directly. `utils/serializers.ts` maps each
model to a DTO (`id` instead of `_id`, no password hashes, no internal flags,
`mine`/`viewerRole` computed per caller). Services accept structural types
(`PublicUserInput`, `ConversationLike`) so `.lean()` documents and populated
documents serialize identically.

## Consistency

- Room commands use atomic updates with a revision check where appropriate, so
  two hosts pressing play at once cannot both increment the revision from the
  same base.
- Queue ordering writes are transactional in intent (replace ordered list) and
  broadcast the full queue, letting clients converge without merge logic.
- Read receipts are idempotent (`$addToSet`) so retries are harmless.
