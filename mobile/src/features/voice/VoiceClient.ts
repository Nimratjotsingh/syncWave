import { getSocket, socketRequest } from '../../realtime/socket';

/**
 * Voice channel client
 * --------------------
 * The server only relays WebRTC signaling (`voice:offer` / `voice:answer` /
 * `voice:ice-candidate`); audio is peer-to-peer and never touches the backend.
 *
 * The actual RTCPeerConnection implementation is intentionally injected because
 * `react-native-webrtc` is a native module: it needs a custom development build
 * and cannot run inside Expo Go. `attachMedia()` is the seam a dev build uses;
 * without it the class still manages channel membership and mute state so the
 * room UI is accurate instead of pretending audio is flowing.
 */
export interface VoiceMember {
  userId: string;
  socketId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  muted: boolean;
  joinedAt: number;
}

export interface VoiceMediaAdapter {
  /** Create a peer connection for a remote participant. */
  createPeer(targetUserId: string, initiator: boolean): Promise<void>;
  handleOffer(fromUserId: string, sdp: unknown): Promise<void>;
  handleAnswer(fromUserId: string, sdp: unknown): Promise<void>;
  handleCandidate(fromUserId: string, candidate: unknown): Promise<void>;
  setMuted(muted: boolean): void;
  close(): void;
}

type Listener = (state: { members: VoiceMember[]; muted: boolean }) => void;

export class VoiceClient {
  private roomId: string | null = null;
  private members: VoiceMember[] = [];
  private muted = true;
  private listeners = new Set<Listener>();
  private media: VoiceMediaAdapter | null = null;
  private wired = false;

  constructor(private readonly userId: string) {}

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({ members: this.members, muted: this.muted });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = { members: this.members, muted: this.muted };
    this.listeners.forEach((listener) => listener(snapshot));
  }

  /** Enables real audio once a native WebRTC adapter is provided. */
  attachMedia(adapter: VoiceMediaAdapter | null): void {
    this.media = adapter;
    if (adapter) adapter.setMuted(this.muted);
  }

  get hasMedia(): boolean {
    return this.media !== null;
  }

  private wire(): void {
    if (this.wired) return;
    const socket = getSocket();
    if (!socket) return;
    this.wired = true;

    socket.on('voice:participant-joined', (payload: { members?: VoiceMember[] }) => {
      if (payload.members) this.members = payload.members;
      this.emit();
    });
    socket.on('voice:participant-left', (payload: { members?: VoiceMember[] }) => {
      if (payload.members) this.members = payload.members;
      this.emit();
    });
    socket.on('voice:mute', (payload: { roomId: string; userId: string }) => {
      if (payload.roomId !== this.roomId) return;
      this.members = this.members.map((m) => (m.userId === payload.userId ? { ...m, muted: true } : m));
      this.emit();
    });
    socket.on('voice:unmute', (payload: { roomId: string; userId: string }) => {
      if (payload.roomId !== this.roomId) return;
      this.members = this.members.map((m) => (m.userId === payload.userId ? { ...m, muted: false } : m));
      this.emit();
    });
    socket.on('voice:offer', (payload: { fromUserId: string; sdp: unknown }) => {
      void this.media?.handleOffer(payload.fromUserId, payload.sdp);
    });
    socket.on('voice:answer', (payload: { fromUserId: string; sdp: unknown }) => {
      void this.media?.handleAnswer(payload.fromUserId, payload.sdp);
    });
    socket.on('voice:ice-candidate', (payload: { fromUserId: string; candidate: unknown }) => {
      void this.media?.handleCandidate(payload.fromUserId, payload.candidate);
    });
  }

  async join(roomId: string): Promise<VoiceMember[]> {
    this.wire();
    const result = await socketRequest<{ members: VoiceMember[]; muted: boolean }>('voice:join', { roomId });
    this.roomId = roomId;
    this.members = result.members;
    this.muted = true;
    this.emit();
    return this.members;
  }

  async leave(): Promise<void> {
    if (!this.roomId) return;
    const roomId = this.roomId;
    this.roomId = null;
    try {
      await socketRequest('voice:leave', { roomId });
    } catch {
      /* leaving is best effort */
    }
    this.media?.close();
    this.members = [];
    this.emit();
  }

  async setMuted(muted: boolean): Promise<void> {
    if (!this.roomId) return;
    this.muted = muted;
    this.media?.setMuted(muted);
    this.emit();
    try {
      await socketRequest(muted ? 'voice:mute' : 'voice:unmute', { roomId: this.roomId });
    } catch {
      /* keep local state; the server broadcast will reconcile */
    }
  }

  /** Relays an SDP offer to one participant. */
  async sendOffer(targetUserId: string, sdp: unknown): Promise<void> {
    if (!this.roomId) return;
    await socketRequest('voice:offer', { roomId: this.roomId, targetUserId, sdp });
  }

  async sendAnswer(targetUserId: string, sdp: unknown): Promise<void> {
    if (!this.roomId) return;
    await socketRequest('voice:answer', { roomId: this.roomId, targetUserId, sdp });
  }

  async sendCandidate(targetUserId: string, candidate: unknown): Promise<void> {
    if (!this.roomId) return;
    await socketRequest('voice:ice-candidate', { roomId: this.roomId, targetUserId, candidate });
  }

  get currentUserId(): string {
    return this.userId;
  }
}
