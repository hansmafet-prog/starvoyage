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
  return user && !user.disabled ? { id: user.id, username: user.username, displayName: user.displayName, role: user.role || 'user', avatar: user.avatar || '', createdAt: user.createdAt, updatedAt: user.updatedAt } : null;
}

function userFile(id) {
  if (!/^u-[a-f0-9]{24}$/.test(id)) throw new Error('invalid user id');
  return path.join(USERS_DIR, `${id}.json`);
}

function passwordRecord(password, salt = randomBytes(16).toString('hex')) {
  return { salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
}

function validateCredentials(username, password) {
  if (!/^[a-z0-9_]{3,32}$/.test(username)) throw new Error('账号需为 3–32 位字母、数字或下划线');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new Error('密码长度需为 8–128 位');
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function deleteUserSessions(userId) {
  const sessions = readJson(SESSIONS_FILE, {});
  Object.keys(sessions).forEach((hash) => { if (sessions[hash].userId === userId) delete sessions[hash]; });
  writeJson(SESSIONS_FILE, sessions);
}

function readUser(id) {
  const user = readJson(userFile(id), null);
  if (!user) throw new Error('用户不存在');
  return user;
}

function activeAdminCount() {
  const index = readJson(INDEX_FILE, {});
  return [...new Set(Object.values(index))].filter((id) => {
    const user = readJson(userFile(id), null);
    return user && user.role === 'admin' && !user.disabled;
  }).length;
}

export function createUser({ username, password, displayName }) {
  const normalized = normalizeUsername(username);
  validateCredentials(normalized, password);
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  if (index[normalized]) throw new Error('该账号已注册');
  const now = new Date().toISOString();
  const user = {
    id: `u-${randomBytes(12).toString('hex')}`,
    username: normalized,
    displayName: String(displayName || normalized).trim().slice(0, 24) || normalized,
    role: 'user',
    disabled: false,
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

export function upsertAdmin({ username = 'admin', password, displayName = '系统管理员' }) {
  const normalized = normalizeUsername(username);
  validateCredentials(normalized, password);
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  const existingId = index[normalized];
  if (existingId) {
    const user = readUser(existingId);
    Object.assign(user, { role: 'admin', disabled: false, displayName: String(displayName).slice(0, 24), ...passwordRecord(password), updatedAt: new Date().toISOString() });
    writeJson(userFile(user.id), user);
    return publicUser(user);
  }
  const user = createUser({ username: normalized, password, displayName });
  const record = readUser(user.id);
  record.role = 'admin';
  writeJson(userFile(record.id), record);
  return publicUser(record);
}

export function verifyUser(username, password) {
  if (typeof password !== 'string' || password.length > 128) return null;
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  const id = index[normalizeUsername(username)];
  if (!id) return null;
  const user = readJson(userFile(id), null);
  if (!user || user.disabled || typeof user.passwordHash !== 'string' || !/^[a-f0-9]{128}$/.test(user.passwordHash) || typeof user.salt !== 'string') return null;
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
  const user = readUser(userId);
  return { state: user.state && typeof user.state === 'object' ? user.state : {}, updatedAt: user.updatedAt };
}

export function saveUserState(userId, state) {
  ensureFiles();
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('用户数据格式无效');
  const serialized = JSON.stringify(state);
  if (serialized.length > 4 * 1024 * 1024) throw new Error('用户数据超过 4MB 限制');
  const file = userFile(userId);
  const user = readUser(userId);
  user.state = JSON.parse(serialized);
  user.updatedAt = new Date().toISOString();
  writeJson(file, user);
  return { state: user.state, updatedAt: user.updatedAt };
}

export function listUsers() {
  ensureFiles();
  const index = readJson(INDEX_FILE, {});
  const users = [...new Set(Object.values(index))].map((id) => readJson(userFile(id), null)).filter(Boolean).map((user) => ({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role || 'user',
    disabled: Boolean(user.disabled),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    stats: {
      plans: Array.isArray(user.state?.plans) ? user.state.plans.length : 0,
      schedules: Array.isArray(user.state?.schedules) ? user.state.schedules.length : 0,
      reviews: Array.isArray(user.state?.reviews) ? user.state.reviews.length : 0,
      xp: Number(user.state?.xp) || 0
    }
  })).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  return { total: users.length, activeAdmins: activeAdminCount(), users };
}

export function setUserDisabled(actorId, targetId, disabled) {
  ensureFiles();
  if (actorId === targetId) throw new Error('不能停用当前管理员账号');
  const user = readUser(targetId);
  if (disabled && user.role === 'admin' && !user.disabled && activeAdminCount() <= 1) throw new Error('不能停用最后一个管理员');
  user.disabled = Boolean(disabled);
  user.updatedAt = new Date().toISOString();
  writeJson(userFile(user.id), user);
  if (user.disabled) deleteUserSessions(user.id);
  return publicUser(readUser(user.id)) || { id: user.id, disabled: true };
}

export function setUserRole(actorId, targetId, role) {
  ensureFiles();
  if (!['admin', 'user'].includes(role)) throw new Error('角色无效');
  if (actorId === targetId && role !== 'admin') throw new Error('不能降级当前管理员账号');
  const user = readUser(targetId);
  if (user.role === 'admin' && role !== 'admin' && !user.disabled && activeAdminCount() <= 1) throw new Error('不能降级最后一个管理员');
  user.role = role;
  user.updatedAt = new Date().toISOString();
  writeJson(userFile(user.id), user);
  return publicUser(user);
}

export function deleteUser(actorId, targetId) {
  ensureFiles();
  if (actorId === targetId) throw new Error('不能删除当前管理员账号');
  const user = readUser(targetId);
  if (user.role === 'admin' && !user.disabled && activeAdminCount() <= 1) throw new Error('不能删除最后一个管理员');
  const index = readJson(INDEX_FILE, {});
  delete index[user.username];
  writeJson(INDEX_FILE, index);
  deleteUserSessions(user.id);
  fs.rmSync(userFile(user.id), { force: true });
  return { ok: true };
}
export function updateUserProfile(userId, { displayName, avatar }) {
  ensureFiles();
  const user = readUser(userId);
  if (displayName !== undefined) {
    const normalized = String(displayName || '').trim();
    if (!normalized || normalized.length > 24) throw new Error('昵称需为 1–24 个字符');
    user.displayName = normalized;
  }
  if (avatar !== undefined) {
    if (typeof avatar !== 'string') throw new Error('头像格式无效');
    if (avatar && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar)) throw new Error('头像仅支持 PNG、JPEG 或 WebP');
    if (avatar.length > 3000000) throw new Error('压缩后的头像数据不能超过 2MB');
    user.avatar = avatar;
  }
  user.updatedAt = new Date().toISOString();
  writeJson(userFile(user.id), user);
  return publicUser(user);
}