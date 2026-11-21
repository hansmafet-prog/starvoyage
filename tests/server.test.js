import test, { after, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { sampleProfile } from '../src/sample-data.js';

const realCreateServer = createServer;
const listenCalls = [];
let useRealHttpServer = false;
const fakeServer = {
  listen(port, host, callback) {
    listenCalls.push({ port, host });
    callback();
  }
};
mock.module('node:http', {
  namedExports: {
    createServer: (...args) => useRealHttpServer ? realCreateServer(...args) : fakeServer
  }
});

const originalArgv = [...process.argv];
const originalPort = process.env.PORT;
const originalHost = process.env.HOST;
process.argv = [process.execPath, resolve('server.js'), '--port', '4602'];
process.env.PORT = '4601';
delete process.env.HOST;
const { createAppServer } = await import('../server.js');
useRealHttpServer = true;
process.argv.splice(0, process.argv.length, ...originalArgv);
if (originalPort === undefined) delete process.env.PORT;
else process.env.PORT = originalPort;
if (originalHost === undefined) delete process.env.HOST;
else process.env.HOST = originalHost;

let server;
let baseUrl;

before(async () => {
  server = createAppServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

test('健康检查和页面白名单文件可正常访问', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const home = await fetch(`${baseUrl}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(await home.text(), /知涯 · 学业规划助手/);

  const script = await fetch(`${baseUrl}/src/app.js`, { method: 'HEAD' });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /text\/javascript/);
  assert.equal(await script.text(), '');
});

test('敏感文件、服务端源码和非公开文件不会通过静态服务暴露', async () => {
  const paths = ['/.env', '/.env.example', '/.git/config', '/package.json', '/server.js', '/src/server/env.js', '/docs/华为云部署指南.md', '/..%2F.env'];
  for (const path of paths) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 404, `${path} 不应公开`);
  }
});

test('规则规划 API 返回完整规划与本地生成提示', async () => {
  const response = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: sampleProfile, engine: 'rule' })
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.message, '当前为本地规则生成');
  assert.equal(result.plan.phases.length, 3);
  assert.equal(result.plan.profile.major, sampleProfile.major);
});

test('无模型密钥时模型 API 自动回退且响应不包含密钥', async (t) => {
  const keys = ['HUAWEI_CLOUD_API_URL', 'HUAWEI_CLOUD_API_KEY', 'HUAWEI_CLOUD_MODEL'];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  keys.forEach((key) => delete process.env[key]);
  t.after(() => {
    for (const key of keys) {
      if (previous.get(key) === undefined) delete process.env[key];
      else process.env[key] = previous.get(key);
    }
  });

  const response = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: sampleProfile, engine: 'model' })
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  const result = JSON.parse(text);
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.requestedEngine, 'model');
  assert.equal(result.meta.fallback, true);
  assert.match(result.meta.message, /当前为本地规则生成/);
  assert.equal(text.includes('HUAWEI_CLOUD_API_KEY'), false);
});

test('规划 API 拒绝错误方法、无效 JSON、缺少资料和超大请求体', async () => {
  const wrongMethod = await fetch(`${baseUrl}/api/plan`);
  assert.equal(wrongMethod.status, 405);

  const invalidJson = await fetch(`${baseUrl}/api/plan`, { method: 'POST', body: '{bad' });
  assert.equal(invalidJson.status, 400);

  const missingProfile = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ engine: 'rule' })
  });
  assert.equal(missingProfile.status, 400);
  assert.match((await missingProfile.json()).message, /有效的规划信息/);

  const oversized = await fetch(`${baseUrl}/api/plan`, { method: 'POST', body: 'x'.repeat(65537) });
  assert.equal(oversized.status, 400);
});

test('静态资源拒绝 POST，非法编码地址返回 400，未知页面返回 404', async () => {
  const post = await fetch(`${baseUrl}/index.html`, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');

  const malformed = await fetch(`${baseUrl}/%E0%A4%A`);
  assert.equal(malformed.status, 400);

  const missing = await fetch(`${baseUrl}/not-found`);
  assert.equal(missing.status, 404);
});

test('命令行入口优先使用 --port 并传入配置的监听地址', () => {
  assert.deepEqual(listenCalls, [{ port: 4602, host: '127.0.0.1' }]);
});