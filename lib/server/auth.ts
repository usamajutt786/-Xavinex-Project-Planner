import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { MongoServerError, ObjectId, type Db } from 'mongodb';
import { database, mongoClient, plannerCollection } from './database';
import { applicationOrigin, HttpError } from './http';
import { createWorkspace, workspaceDatabase } from './workspace-repository';

interface User { _id: ObjectId; username: string; name: string; passwordHash: string; createdAt: Date }
interface Session { _id: string; ownerId: ObjectId; expiresAt: Date; createdAt: Date }
interface RateLimit { _id: string; count: number; expiresAt: Date }

const cookieName = 'xavinex_session';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const dummySalt = randomBytes(16).toString('hex');
const day = 86400;
let indexes: Promise<unknown> | undefined;

async function authDatabase() {
  const db = await database();
  indexes ??= Promise.all([
    plannerCollection<User>(db, 'users').createIndex({ username: 1 }, { unique: true }),
    plannerCollection<Session>(db, 'sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    plannerCollection<Session>(db, 'sessions').createIndex({ ownerId: 1 }),
    plannerCollection<RateLimit>(db, 'authRateLimits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]).catch((error) => { indexes = undefined; throw error; });
  await indexes;
  return db;
}

async function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

function duplicate(error: unknown) {
  return error instanceof MongoServerError && error.code === 11000;
}

export async function currentSession() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = await authDatabase();
  const session = await plannerCollection<Session>(db, 'sessions').findOne({ _id: digest(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await plannerCollection<User>(db, 'users').findOne({ _id: session.ownerId }, { projection: { name: 1, username: 1 } });
  return user && { id: user._id, name: user.name, username: user.username };
}

export async function requireSession() {
  const user = await currentSession();
  if (!user) throw new HttpError(401, 'Sign in to access your workspace.');
  return user;
}

async function rateLimit(db: Db, request: Request, action: string, username: string) {
  const limits = plannerCollection<RateLimit>(db, 'authRateLimits');
  const interval = 15 * 60_000;
  const window = Math.floor(Date.now() / interval);
  const trustedHeader = process.env.AUTH_CLIENT_IP_HEADER;
  const network = trustedHeader && request.headers.get(trustedHeader)?.split(',')[0].trim();
  const buckets = [
    { scope: 'account:' + username, max: action === 'login' ? 12 : 5 },
    { scope: network ? 'network:' + network : 'global', max: network ? 60 : 300 },
  ];
  for (const bucket of buckets) {
    const _id = digest(JSON.stringify([action, bucket.scope, window]));
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * interval) } };
    let record;
    try {
      record = await limits.findOneAndUpdate({ _id }, update, { upsert: true, returnDocument: 'after' });
    } catch (error) {
      if (!duplicate(error)) throw error;
      record = await limits.findOneAndUpdate({ _id }, update, { returnDocument: 'after' });
    }
    if (!record || record.count > bucket.max) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
  }
}

export async function authenticate(request: Request, action: 'signup' | 'login', input: {
  username: string; password: string; name?: string; remember?: boolean;
}) {
  const db = await authDatabase();
  const { username, password } = input;
  await rateLimit(db, request, action, username);
  const users = plannerCollection<User>(db, 'users');
  if (action === 'signup') {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password, salt);
    try {
      await workspaceDatabase();
      const ownerId = new ObjectId();
      const client = await mongoClient();
      await client.withSession((session) => session.withTransaction(async () => {
        await users.insertOne({ _id: ownerId, name: input.name ?? '', username,
          passwordHash: salt + ':' + hash.toString('hex'), createdAt: new Date() }, { session });
        await createWorkspace(db, ownerId, session);
      }, { writeConcern: { w: 'majority' } }));
    } catch (error) {
      if (duplicate(error)) throw new HttpError(409, 'That username is already in use.');
      throw error;
    }
    return;
  }
  const user = await users.findOne({ username });
  const [salt, hash] = user?.passwordHash.split(':') ?? [dummySalt, '0'.repeat(128)];
  const supplied = await derive(password, salt);
  if (!timingSafeEqual(supplied, Buffer.from(hash, 'hex')) || !user) {
    throw new HttpError(401, 'The username or password is incorrect.');
  }
  const jar = await cookies();
  const prior = jar.get(cookieName)?.value;
  const sessions = plannerCollection<Session>(db, 'sessions');
  if (prior && /^[a-f0-9]{64}$/.test(prior)) await sessions.deleteOne({ _id: digest(prior) });
  const token = randomBytes(32).toString('hex');
  const maxAge = input.remember ? 30 * day : day;
  await sessions.insertOne({ _id: digest(token), ownerId: user._id, createdAt: new Date(), expiresAt: new Date(Date.now() + maxAge * 1000) });
  jar.set(cookieName, token, {
    httpOnly: true, sameSite: 'lax', path: '/', secure: !isLocalHttp(request),
    ...(input.remember && { maxAge }),
  });
}

function isLocalHttp(request: Request) {
  const url = new URL(applicationOrigin(request));
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

export async function logout(request: Request) {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await plannerCollection<Session>(await database(), 'sessions').deleteOne({ _id: digest(token) });
  }
  jar.set(cookieName, '', { httpOnly: true, sameSite: 'lax', path: '/', secure: !isLocalHttp(request), maxAge: 0 });
}
