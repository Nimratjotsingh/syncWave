# Voice rooms

## Topology

Voice is peer-to-peer WebRTC. The backend is a signaling relay only; audio never
touches the server, is never recorded and is never stored.

```
participant A ── SDP offer  ──▶ server ──▶ participant B
participant B ── SDP answer ──▶ server ──▶ participant A
both          ── ICE candidates ─▶ server ─▶ each other
A ◀════════════════════ encrypted media (DTLS-SRTP) ════════════════════▶ B
```

The server joins each participant's socket to a `voice:<roomId>` channel and
checks room membership before relaying any offer, answer or candidate. Relays
are rate-limited (80 per 10 seconds per socket) to stop signaling floods.

## Sequence

1. The client calls `voice:join { roomId }`. The server verifies the caller is a
   room member, joins the channel, forces the mute flag to `true`, and returns
   the current member list.
2. For each existing member, the joining client creates a peer connection and
   sends an offer through `voice:offer`. Existing members answer with
   `voice:answer`. ICE candidates flow through `voice:ice-candidate`.
3. Mute/unmute is server-broadcast (`voice:mute` / `voice:unmute`) so every
   participant sees the same state.
4. Leaving or disconnecting emits `voice:participant-left` with a fresh member
   list; peers close their connections.

Microphones always start muted. There is no auto-join and no background audio
capture.

## Why audio needs a development build

`react-native-webrtc` is a native module. Expo Go ships a fixed set of native
modules and cannot load it, so SyncWave deliberately does **not** bundle it:
adding it would break Expo Go for everyone exploring the app.

The mobile code is split so this is a swap, not a rewrite:

- `mobile/src/features/voice/VoiceClient.ts` implements channel membership,
  mute state, presence and signaling, and exposes `attachMedia(adapter)`.
- `VoiceMediaAdapter` is the small interface a native layer implements:
  `createPeer`, `handleOffer`, `handleAnswer`, `handleCandidate`, `setMuted`,
  `close`.
- `VoiceRoomScreen` joins the real channel and shows accurate participant and
  mute state. Without an adapter it explains that audio requires a dev build
  instead of pretending the microphone is live.

To enable audio:

```bash
cd mobile
npx expo install react-native-webrtc
npx expo prebuild        # generates android/ and ios/
```

Add the microphone permission (already declared: `RECORD_AUDIO`,
`NSMicrophoneUsageDescription`) and implement an adapter that creates
`RTCPeerConnection`s, adds the local audio track and plays remote tracks. Call
`client.attachMedia(adapter)` in `VoiceRoomScreen`.

## TURN

STUN alone works on many home networks. Symmetric NAT and restrictive corporate
networks need TURN. Configure an ICE server list in the adapter:

```ts
const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'turn:turn.example.com:3478', username, credential },
  ],
};
```

TURN credentials are issued by your infrastructure and belong in the adapter /
environment, never in the repository. Media is still peer-to-peer when a direct
path exists; TURN relays only when required.

## Limits and honest caveats

- Mesh topology: each participant connects to every other. Suitable for small
  rooms (roughly 6–8 people). Larger calls need an SFU, which is out of scope.
- The signaling layer is covered by the backend typecheck and the shared room
  authorisation code, but audio itself has **not** been verified in this
  workspace: it needs a physical device and a native build.
- No noise suppression, echo cancellation tuning or device selection is
  implemented; the platform WebRTC defaults apply.
