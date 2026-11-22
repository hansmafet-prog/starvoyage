import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let store;
let dataDir;
let previousDataDir;
let user;
const credentials = { username: 'Test_User', password: 'TestPass!123', displayName: '测试同学' };

before(async () => {
  previousDataDir = process.env.ZHIYA_DATA_DIR;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starvoyage-users-'));
  process.env.ZHIYA_DATA_DIR = dataDir;
  store = await import(`../src/server/user-store.js?test=${Date.now()}`);
});

after(() => {
  if (previousDataDir === undefined) delete process.env.ZHIYA_DATA_DIR;
  else process.env.ZHIYA_DATA_DIR = previousDataDir;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('注册校验账号密码并规范化用户名，磁盘不保存明文密码', () => {
  assert.throws(() => store.createUser({ username: 'a', password: credentials.password }), /账号需为/);
  assert.throws(() => store.createUser({ username: 'bad-name', password: credentials.password }), /账号需为/);
  assert.throws(() => store.createUser({ username: 'valid_user', password: 'short' }), /密码长度/);
  assert.throws(() => store.createUser({ username: 'valid_user', password: 'x'.repeat(129) }), /密码长度/);
  user = store.createUser(credentials);
  assert.equal(user.username, 'test_user');
  assert.equal(user.displayName, '测试同学');
  assert.match(user.id, /^u-[a-f0-9]{24}$/);
  assert.equal(user.passwordHash, undefined);
  assert.equal(user.password, undefined);
  assert.throws(() => store.createUser({ ...credentials, username: 'TEST_USER' }), /该账号已注册/);
  const record = fs.readFileSync(path.join(dataDir, 'users', `${user.id}.json`), 'utf8');
  assert.ok(!record.includes(credentials.password));
  const parsed = JSON.parse(record);
  assert.match(parsed.passwordHash, /^[a-f0-9]{128}$/);
  assert.ok(parsed.salt.length >= 32);
});

test('密码验证覆盖成功、错误、未知账号和异常输入', () => {
  assert.equal(store.verifyUser('TEST_USER', credentials.password).id, user.id);
  assert.equal(store.verifyUser('test_user', 'WrongPass!123'), null);
  assert.equal(store.verifyUser('unknown_user', credentials.password), null);
  assert.equal(store.verifyUser('test_user', null), null);
  assert.equal(store.verifyUser('test_user', 'x'.repeat(129)), null);
});

test('用户状态原子保存并可跨会话恢复，非法状态和 ID 被拒绝', () => {
  assert.deepEqual(store.getUserState(user.id).state, {});
  const state = { plans: [{ id: 'p1', goal: '期末90+' }], done: { p1: ['0:0'] }, xp: 10 };
  const saved = store.saveUserState(user.id, state);
  assert.deepEqual(saved.state, state);
  assert.ok(Date.parse(saved.updatedAt) > 0);
  assert.deepEqual(store.getUserState(user.id).state, state);
  assert.throws(() => store.saveUserState(user.id, null), /用户数据格式无效/);
  assert.throws(() => store.saveUserState(user.id, []), /用户数据格式无效/);
  assert.throws(() => store.saveUserState(user.id, { value: 'x'.repeat(4 * 1024 * 1024) }), /超过 4MB/);
  assert.throws(() => store.getUserState('bad-id'), /invalid user id/);
  assert.throws(() => store.getUserState('u-000000000000000000000000'), /用户不存在/);
});

test('多设备会话互不挤下线，退出和过期令牌均失效', (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const first = store.createSession(user.id);
  const second = store.createSession(user.id);
  assert.notEqual(first.token, second.token);
  assert.equal(store.getUserBySession(first.token).id, user.id);
  assert.equal(store.getUserBySession(second.token).id, user.id);
  store.deleteSession(first.token);
  assert.equal(store.getUserBySession(first.token), null);
  assert.equal(store.getUserBySession(second.token).id, user.id);
  now += 8 * 24 * 60 * 60 * 1000;
  assert.equal(store.getUserBySession(second.token), null);
  assert.equal(store.getUserBySession(''), null);
  store.deleteSession('');
});

test('损坏的账号密码记录和不存在用户不会导致登录异常', () => {
  const other = store.createUser({ username: 'broken_user', password: credentials.password });
  const file = path.join(dataDir, 'users', `${other.id}.json`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  record.passwordHash = 'broken';
  fs.writeFileSync(file, JSON.stringify(record));
  assert.equal(store.verifyUser(other.username, credentials.password), null);
  fs.unlinkSync(file);
  assert.equal(store.verifyUser(other.username, credentials.password), null);
});