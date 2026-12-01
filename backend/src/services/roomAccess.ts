import type { Types } from 'mongoose';
import type { IWatchRoom } from '../models/WatchRoom';

const eq = (a: unknown, b: string) => String(a) === b;

export function memberRole(room: IWatchRoom, userId: string): 'owner' | 'moderator' | 'member' | null {
  if (eq(room.ownerId, userId)) return 'owner';
  const member = room.members.find((m) => eq(m.userId, userId));
  if (!member) return null;
  return member.role;
}

export function isMember(room: IWatchRoom, userId: string): boolean {
  return Boolean(memberRole(room, userId));
}

export function isBanned(room: IWatchRoom, userId: string): boolean {
  return (room.bannedUserIds ?? []).some((id) => eq(id, userId));
}

export function isModerator(room: IWatchRoom, userId: string): boolean {
  const role = memberRole(room, userId);
  return role === 'owner' || role === 'moderator';
}

export function canControlPlayback(room: IWatchRoom, userId: string): boolean {
  if (isModerator(room, userId)) return true;
  if (!isMember(room, userId)) return false;
  return Boolean(room.roomPermissions?.everyoneControls);
}

export function canAddMedia(
  room: IWatchRoom,
  userId: string,
  isFriendOfHost: boolean,
): boolean {
  if (!isMember(room, userId)) return false;
  const role = memberRole(room, userId);
  if (role === 'owner' || role === 'moderator') return true;
  switch (room.roomPermissions?.addPermission ?? 'everyone') {
    case 'everyone':
      return true;
    case 'friends':
      return isFriendOfHost;
    case 'moderators':
      return false;
    case 'host':
      return false;
    default:
      return false;
  }
}

export function canVote(room: IWatchRoom, userId: string): boolean {
  if (!isMember(room, userId)) return false;
  const role = memberRole(room, userId);
  if (role === 'owner' || role === 'moderator') return true;
  return Boolean(room.roomPermissions?.everyoneCanVote);
}

export function canManageQueue(room: IWatchRoom, userId: string, itemAddedBy: string): boolean {
  const role = memberRole(room, userId);
  if (role === 'owner') return true;
  if (role === 'moderator') return true;
  if (room.roomPermissions?.hostOnlyQueueManagement) return false;
  return itemAddedBy === userId;
}

export function canModerate(room: IWatchRoom, userId: string): boolean {
  return isModerator(room, userId);
}

/** Whether a user is allowed to enter this room at all. */
export function canJoinRoom(
  room: IWatchRoom,
  userId: string,
  opts: { isFriendOfHost: boolean; invited: boolean },
): { allowed: boolean; reason?: string } {
  if (room.endedAt) return { allowed: false, reason: 'Room has ended' };
  if (isBanned(room, userId)) return { allowed: false, reason: 'You are banned from this room' };
  if (isMember(room, userId)) return { allowed: true };
  if (room.isLocked) return { allowed: false, reason: 'Room is locked' };
  if (room.members.length >= room.maximumParticipants) {
    return { allowed: false, reason: 'Room is full' };
  }
  switch (room.privacy) {
    case 'public':
      return { allowed: true };
    case 'friends':
      return opts.isFriendOfHost
        ? { allowed: true }
        : { allowed: false, reason: 'This room is for friends of the host' };
    case 'invite':
      return opts.invited
        ? { allowed: true }
        : { allowed: false, reason: 'This room is invite-only' };
    case 'private':
      return opts.invited
        ? { allowed: true }
        : { allowed: false, reason: 'This room is private' };
    default:
      return { allowed: false, reason: 'Cannot join room' };
  }
}

export function isFriendOf(userFriends: Types.ObjectId[] | string[], userId: string): boolean {
  return (userFriends ?? []).some((id) => eq(id, userId));
}
