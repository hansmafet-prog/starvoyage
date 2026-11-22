import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.dirname(fileURLToPath(new URL('../../', import.meta.url)));
const DATA_ROOT = process.env.ZHIYA_DATA_DIR || (process.platform === 'linux' ? '/var/lib/zhiya' : path.join(PROJECT_ROOT, '.data'));
const USERS_DIR = path.join(DATA_ROOT, 'users');
const INDEX_FILE = path.join(DATA_ROOT, 'index.json');
const SESSIONS_FILE = path.join(DATA_ROOT, 'sessions.json');
const SESSION_AGE = 7 * 24 * 60 * 60 * 1000;

function ensureFiles() {
  fs.mkdirSync(USERS_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(INDEX_FILE)) writeJson(INDEX_FILE, {});
  if (!fs.existsSync(SESSIONS_FILE)) writeJson(SESSIONS_FILE, {});
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.${randomBytes(5).toString('hex')}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function publicUser(user) {
  return user ? { id: user.id, username: user.username, displayName: user.displayName, createdAt: user.createdAt, updatedAt: user.updatedAt } : null;
}

function userFile(id) {
  if (!/^u-[a-f0-9]{24}$/.test(id)) throw new Error('invalid user id');
  return path.join(USERS_DIR, `${id}.json`);
}

function passwordRecord(password, salt = randomBytes(16).toString('hex')) {
  return { salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createUser({ username, password, displayName }) {
  const normalized = normalizeUsername(username);
  if (!/^[a-z0-9_]{3,32}$/.test(normalized)) throw new Error('账号需为 3–32 位字母、数字或下划线');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new Error('密码长度需为 8–128 位');
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  if (index[normalized]) throw new Error('该账号已注册');
  const now = new Date().toISOString();
  const user = {
    id: `u-${randomBytes(12).toString('hex')}`,
    username: normalized,
    displayName: String(displayName || normalized).trim().slice(0, 24) || normalized,
    ...passwordRecord(password),
    state: {},
    createdAt: now,
    updatedAt: now
  };
  writeJson(userFile(user.id), user);
  index[normalized] = user.id;
  writeJson(INDEX_FILE, index);
  return publicUser(user);
}

export function verifyUser(username, password) {
  if (typeof password !== 'string' || password.length > 128) return null;
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  const id = index[normalizeUsername(username)];
  if (!id) return null;
  const user = readJson(userFile(id), null);
  if (!user || typeof user.passwordHash !== 'string' || !/^[a-f0-9]{128}$/.test(user.passwordHash) || typeof user.salt !== 'string') return null;
  const expected = Buffer.from(user.passwordHash, 'hex');
  const actual = scryptSync(password, user.salt, expected.length);
  return timingSafeEqual(expected, actual) ? publicUser(user) : null;
}

export function createSession(userId) {
  ensureFiles();
  const sessions = readJson(SESSIONS_FILE, {});
  const now = Date.now();
  Object.keys(sessions).forEach((hash) => { if (sessions[hash].expiresAt <= now) delete sessions[hash]; });
  const token = randomBytes(32).toString('base64url');
  sessions[tokenHash(token)] = { userId, expiresAt: now + SESSION_AGE };
  writeJson(SESSIONS_FILE, sessions);
  return { token, expiresAt: now + SESSION_AGE };
}

export function getUserBySession(token) {
  if (!token) return null;
  ensureFiles();
  const sessions = readJson(SESSIONS_FILE, {});
  const session = sessions[tokenHash(token)];
  if (!session || session.expiresAt <= Date.now()) return null;
  return publicUser(readJson(userFile(session.userId), null));
}

export function deleteSession(token) {
  if (!token) return;
  ensureFiles();
  const sessions = readJson(SESSIONS_FILE, {});
  delete sessions[tokenHash(token)];
  writeJson(SESSIONS_FILE, sessions);
}

export function getUserState(userId) {
  ensureFiles();
  const user = readJson(userFile(userId), null);
  if (!user) throw new Error('用户不存在');
  return { state: user.state && typeof user.state === 'object' ? user.state : {}, updatedAt: user.updatedAt };
}

export function saveUserState(userId, state) {
  ensureFiles();
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('用户数据格式无效');
  const serialized = JSON.stringify(state);
  if (serialized.length > 4 * 1024 * 1024) throw new Error('用户数据超过 4MB 限制');
  const file = userFile(userId);
  const user = readJson(file, null);
  if (!user) throw new Error('用户不存在');
  user.state = JSON.parse(serialized);
  user.updatedAt = new Date().toISOString();
  writeJson(file, user);
  return { state: user.state, updatedAt: user.updatedAt };
}