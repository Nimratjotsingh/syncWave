import os from 'node:os';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../../src/app';
import { AdminAuditLog } from '../../src/models/AdminAuditLog';
import { RefreshToken } from '../../src/models/RefreshToken';
import { RoomReport } from '../../src/models/RoomReport';
import { User, type IUser } from '../../src/models/User';
import { WatchRoom } from '../../src/models/WatchRoom';
import { mintRefreshToken, signAccessToken } from '../../src/utils/tokens';

const app = createApp();
const TEST_MONGO_URI =
  process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/syncwave_test';
let counter = 0;

const bearer = (user: IUser) =>
  `Bearer ${signAccessToken({
    userId: String(user._id),
    username: user.username,
    tokenVersion: user.tokenVersion ?? 0,
  }).token}`;

async function createUser(overrides: Record<string, unknown> = {}) {
  counter += 1;
  const username = (overrides.username as string) ?? `tester${counter}`;
  return User.create({
    username,
    displayName: username,
    email: `${username}@example.com`,
    emailVerified: true,
    ...overrides,
  });
}

async function createRoom(owner: IUser, overrides: Record<string, unknown> = {}) {
  counter += 1;
  return WatchRoom.create({
    name: `Test room ${counter}`,
    ownerId: owner._id,
    roomCode: `CODE${counter}`,
    privacy: 'public',
    category: 'movies',
    members: [{ userId: owner._id, role: 'owner' }],
    ...overrides,
  });
}

beforeAll(async () => {
  // Connect to the dedicated test database directly; the app's connectDatabase
  // retries for 40s, which is longer than Jest's hook timeout.
  // `runtimeAdapters.os` works around a driver 7.6 handshake bug under Jest
  // (NODE-7832: "Missing required sub-document 'driver'"); Node/tsx does not
  // need it, but it is harmless there too.
  await mongoose.connect(TEST_MONGO_URI, {
    serverSelectionTimeoutMS: 8000,
    autoIndex: true,
    runtimeAdapters: { os },
  } as unknown as mongoose.ConnectOptions);
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Promise.all([
    AdminAuditLog.deleteMany({}),
    RoomReport.deleteMany({}),
    RefreshToken.deleteMany({}),
    WatchRoom.deleteMany({}),
    User.deleteMany({}),
  ]);
  counter = 0;
});

describe('admin API', () => {
  it('returns 403 for non-admin accounts', async () => {
    const admin = await createUser({ role: 'admin' });
    const member = await createUser();

    await request(app).get('/api/admin/overview').set('Authorization', bearer(admin)).expect(200);
    const denied = await request(app).get('/api/admin/overview').set('Authorization', bearer(member));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    await request(app).get('/api/admin/audit').set('Authorization', bearer(member)).expect(403);
  });

  it('promotes and demotes a user, with the change applying to their live session', async () => {
    const admin = await createUser({ role: 'admin' });
    const target = await createUser();
    const targetToken = bearer(target);

    const promoted = await request(app)
      .patch(`/api/admin/users/${String(target._id)}`)
      .set('Authorization', bearer(admin))
      .send({ role: 'admin' })
      .expect(200);
    expect(promoted.body.data.role).toBe('admin');
    await request(app).get('/api/admin/overview').set('Authorization', targetToken).expect(200);

    const demoted = await request(app)
      .patch(`/api/admin/users/${String(target._id)}`)
      .set('Authorization', bearer(admin))
      .send({ role: 'user' })
      .expect(200);
    expect(demoted.body.data.role).toBe('user');
    await request(app).get('/api/admin/overview').set('Authorization', targetToken).expect(403);

    const audit = await request(app)
      .get('/api/admin/audit')
      .set('Authorization', bearer(admin))
      .expect(200);
    const entries = audit.body.data.items;
    const roleEntries = entries.filter(
      (entry: { action: string }) => entry.action === 'user.role',
    );
    expect(roleEntries).toHaveLength(2);
    expect(roleEntries.every((entry: { actor: string }) => entry.actor === admin.username)).toBe(true);
    expect(roleEntries[0].targetId).toBe(String(target._id));
  });

  it('suspending revokes access and refresh sessions and blocks login', async () => {
    const admin = await createUser({ role: 'admin' });
    const victim = await createUser({
      username: 'victim',
      passwordHash: await bcrypt.hash('Password123', 4),
    });
    const accessToken = bearer(victim);
    const minted = mintRefreshToken();
    await RefreshToken.create({
      userId: victim._id,
      tokenHash: minted.tokenHash,
      family: minted.family,
      jti: minted.jti,
      expiresAt: minted.expiresAt,
    });

    await request(app).get('/api/auth/sessions').set('Authorization', accessToken).expect(200);

    await request(app)
      .patch(`/api/admin/users/${String(victim._id)}`)
      .set('Authorization', bearer(admin))
      .send({ suspended: true })
      .expect(200);

    // Suspension is checked before token version, so the live token returns 403.
    await request(app).get('/api/auth/sessions').set('Authorization', accessToken).expect(403);
    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: minted.token })
      .expect(401);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: victim.email, password: 'Password123' });
    expect(login.status).toBe(403);

    const revoked = await RefreshToken.findOne({ tokenHash: minted.tokenHash }).lean();
    expect(revoked?.revokedAt).toBeTruthy();
    const stored = await User.findById(victim._id).lean();
    expect(stored?.tokenVersion).toBe(1);

    const audit = await AdminAuditLog.findOne({ action: 'user.suspend' }).lean();
    expect(audit?.detail).toContain('@victim');

    await request(app)
      .patch(`/api/admin/users/${String(victim._id)}`)
      .set('Authorization', bearer(admin))
      .send({ suspended: false })
      .expect(200);
    await request(app)
      .post('/api/auth/login')
      .send({ email: victim.email, password: 'Password123' })
      .expect(200);
    expect(await AdminAuditLog.countDocuments({ action: 'user.restore' })).toBe(1);
  });

  it('ends a live room once and records the action', async () => {
    const admin = await createUser({ role: 'admin' });
    const owner = await createUser();
    const room = await createRoom(owner, {
      name: 'Admin end test',
      currentMedia: {
        provider: 'youtube',
        mediaType: 'video',
        mediaId: 'abc123',
        url: 'https://www.youtube.com/watch?v=abc123',
        title: 'Demo',
      },
    });

    const ended = await request(app)
      .post(`/api/admin/rooms/${String(room._id)}/end`)
      .set('Authorization', bearer(admin))
      .expect(200);
    expect(ended.body.data.endedAt).toBeTruthy();

    const stored = await WatchRoom.findById(room._id).lean();
    expect(stored?.endedAt).toBeTruthy();
    expect(stored?.playbackState).toBe('paused');

    await request(app)
      .post(`/api/admin/rooms/${String(room._id)}/end`)
      .set('Authorization', bearer(admin))
      .expect(200);
    expect(await AdminAuditLog.countDocuments({ action: 'room.end' })).toBe(1);

    const audit = await AdminAuditLog.findOne({ action: 'room.end' }).lean();
    expect(audit?.actorUsername).toBe(admin.username);
    expect(audit?.detail).toContain('Admin end test');
  });

  it('reports overview counts from the database', async () => {
    const admin = await createUser({ role: 'admin' });
    await createUser({ isOnline: true });
    await createUser();
    const owner = await createUser();
    await createRoom(owner, {
      currentMedia: {
        provider: 'youtube',
        mediaType: 'video',
        mediaId: 'live1',
        url: 'https://www.youtube.com/watch?v=live1',
        title: 'Live one',
      },
    });
    await createRoom(owner, { privacy: 'private', category: 'tv' });
    const endedRoom = await createRoom(owner, { endedAt: new Date() });
    await RoomReport.create({
      roomId: endedRoom._id,
      reportedBy: admin._id,
      reason: 'spam',
      description: 'Overview test report',
    });

    const response = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', bearer(admin))
      .expect(200);
    const data = response.body.data;
    expect(data.users.total).toBe(4);
    expect(data.users.online).toBe(1);
    expect(data.rooms.total).toBe(3);
    expect(data.rooms.live).toBe(2);
    expect(data.rooms.ended).toBe(1);
    expect(data.rooms.createdToday).toBe(3);
    expect(data.reports.open).toBe(1);
    expect(data.categories).toEqual(
      expect.arrayContaining([{ name: 'movies', count: 1 }]),
    );
    expect(data.providers).toEqual(
      expect.arrayContaining([{ name: 'youtube', count: 1 }]),
    );
    expect(data.privacy).toEqual(
      expect.arrayContaining([{ name: 'public', count: 1 }, { name: 'private', count: 1 }]),
    );
    expect(data.recentUsers).toHaveLength(4);
    expect(data.recentRooms).toHaveLength(2);
    expect(data.series.days).toHaveLength(14);
  });
});
