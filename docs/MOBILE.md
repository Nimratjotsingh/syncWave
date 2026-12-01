# Mobile app

Expo SDK 58 (React Native 0.88), TypeScript, React Navigation 7, Zustand,
TanStack Query, Socket.IO client, Reanimated, Gesture Handler, expo-blur,
expo-linear-gradient and react-native-webview. There is no UI kit: every control
is a project component built on the glass primitives.

## Running

```bash
cd mobile
npm install
npx expo start
```

Configuration resolution (`src/lib/config.ts`):

1. `EXPO_PUBLIC_API_URL` (recommended; put it in `mobile/.env`).
2. `expo.extra.apiUrl` from `app.json`.
3. `http://127.0.0.1:4000` (iOS simulator) or `http://10.0.2.2:4000` (Android
   emulator).

A physical device must use the computer's LAN IP; `localhost` points at the
phone. No API keys ship in the app.

## Structure

```
src/
  api/         fetch client, refresh, endpoints, query keys
  components/  glass primitives + feature components
  features/    YouTube embed HTML, browser adapter, voice client
  hooks/       useRoomSync
  lib/         config, formatting, secure storage, settings defaults
  navigation/  root stack, tabs, typed params, navigation ref
  realtime/    socket lifecycle + single event bridge
  screens/     auth, main, chat, rooms, media, browser, profile
  store/       auth, room, mini-player
  theme/       Liquid Glass tokens + provider
  types/       shared DTO types
```

## Screens

Auth: splash, onboarding, login, register, verify email, forgot/reset password.

Tabs: Home (quick actions, continue watching, your rooms, friends' rooms, live
rooms), Chats (search, unread, pinned), Watch (discovery with category/media
filters and sorting), Browser (in-app browser, bookmarks, media capability
banner, "watch together"), Profile (stats, menu, appearance, sign out).

Chat: conversation screen (pagination, replies, edits, deletes, reactions,
attachments, typing, receipts, image preview) and details (participants, rename,
mute/pin/archive, leave/delete).

Rooms: create, join by code, watch party, listen-together, settings (visibility,
permissions, moderator/kick/ban/transfer, end/leave), invites (code, share,
friend multi-select), reports, voice room.

Media: YouTube discovery (search/trending, queue or play now), queue, playlist.

Profile/settings: public profile, edit profile, friends, requests, search,
blocked, notifications, settings (notification prefs, sessions, delete account),
privacy, appearance, about.

Browser: history (server watch history + local page visits) and bookmarks.

## Playback

`YouTubePlayer` wraps the official IFrame API in a WebView. Commands
(`play`, `pause`, `seek`, `rate`, `mute`, `reload`) are injected as JavaScript;
the player reports state and position back through `postMessage`. Video IDs are
validated and the WebView is restricted to YouTube origins so tapping a title
cannot navigate the embed away.

Sync lives in `useRoomSync` and the room store. The player is seeked once per
server revision and corrected locally after 1.5s of drift. Audio rooms keep the
same embed mounted off-screen so audio continues while artwork is shown.

`MiniPlayer` is an in-app floating player, not native OS Picture-in-Picture. It
controls the room's playback through the socket, survives navigation and expands
back into the room.

## In-app browser

`features/browser/adapter.ts` injects a script that discovers `<video>`/`<audio>`
elements in the top document, reports state and accepts play/pause/seek/rate.

This is a cooperative adapter: it cannot reach cross-origin iframes, DRM
(EME/Widevine/FairPlay) or pages that block embedding. In those cases the UI
shows "Sync unavailable" with an explanation and an "Open" action. It never
bypasses DRM, CORS or paywalls.

## Design system

`ScreenBackground` paints the gradient and colour blooms; `GlassSurface` layers
blur, tint, sheen and a hairline border. `useTheme()` exposes colours, radii,
spacing, typography, shadows, `scheme`, `mode`, `blurEnabled`, `setMode` and
`setBlurEnabled`. Preferences persist in AsyncStorage; tokens persist in the
platform keychain (expo-secure-store).

## Permissions

- Photos / files: sharing images and attachments (`expo-image-picker`,
  `expo-document-picker`).
- Microphone: only requested when a native voice adapter exists; voice rooms
  start muted.
- Notifications: device registration endpoint exists; a push token provider is
  required in a development build.

## Known limitations

- TypeScript typecheck passes; the app has not been run on a device in this
  workspace, so layout and visual polish are unverified.
- Voice audio and native PiP need a development build (see `docs/VOICE.md`).
- Push notifications need a native token provider; only the registration API and
  notification inbox are implemented end to end.
- Health/rate-limit tuning for very large rooms is not load-tested.
