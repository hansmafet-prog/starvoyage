/* 星航 v0.4 服务端集成测试：子进程起服务，验证静态、健康、规划回退、SSE 与路径穿越防护 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
let child;

before(async () => {
  child = spawn(process.execPath, ['server-next.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), MAAS_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('server start timeout')), 8000);
    child.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); resolve(); } });
    child.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
after(() => { child?.kill(); });

test('health 报告未配置 MaaS', async () => {
  const r = await fetch(`${BASE}/api/health`); const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.maas, false); assert.equal(j.configured, false);
});

test('首页与静态资源可达', async () => {
  const r = await fetch(`${BASE}/`); const t = await r.text();
  assert.equal(r.status, 200); assert.ok(t.includes('星航')); assert.ok(t.includes('桂林电子科技大学'));
  const css = await fetch(`${BASE}/css/app.css`); assert.equal(css.status, 200);
  const js = await fetch(`${BASE}/js/app.js`); assert.equal(js.status, 200);
});

test('路径穿越被拒绝', async () => {
  // fetch 会在客户端归一化 dot-segments，故用原始 http 请求保留编码路径
  const { default: http } = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/%2e%2e/server-next.js', method: 'GET' }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(status, 403);
});

test('无密钥时规划回退本地规则', async () => {
  const r = await fetch(`${BASE}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { courses: '高等数学、C语言', goal: '期末90+', grade: '大一', weeklyHours: 15 } }) });
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.meta.engine, 'rule'); assert.equal(j.meta.fallback, true);
  assert.ok(Array.isArray(j.plan.phases) && j.plan.phases.length >= 3);
});

test('显式 rule 引擎不回退标记', async () => {
  const r = await fetch(`${BASE}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { courses: '高等数学', goal: '过四级' }, engine: 'rule' }) });
  const j = await r.json();
  assert.equal(j.meta.engine, 'rule'); assert.equal(j.meta.fallback, false);
});

test('非法 profile 返回 400', async () => {
  const r = await fetch(`${BASE}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { courses: '', goal: '' } }) });
  assert.equal(r.status, 400);
});

test('无密钥时 chat 以 SSE DONE 结束', async () => {
  const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }) });
  assert.equal(r.status, 200); assert.ok(r.headers.get('content-type').includes('text/event-stream'));
  const t = await r.text(); assert.ok(t.includes('data: [DONE]'));
});

test('chat 非法消息返回 400', async () => {
  const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [] }) });
  assert.equal(r.status, 400);
});

test('共享规则模块可供浏览器导入', async () => {
  const p = await fetch(`${BASE}/shared/planner.js`); const pt = await p.text();
  assert.equal(p.status, 200); assert.ok(pt.includes('export function generatePlan'));
  const c = await fetch(`${BASE}/shared/course-parser.js`); const ct = await c.text();
  assert.equal(c.status, 200); assert.ok(ct.includes('export function extractCourses'));
});

test('HEAD 请求返回空头体', async () => {
  const r = await fetch(`${BASE}/`, { method: 'HEAD' });
  assert.equal(r.status, 200); assert.equal((await r.text()).length, 0);
});

test('借共享前缀穿越仍被拒绝', async () => {
  const { default: http } = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/shared/../../server-next.js', method: 'GET' }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(status, 403);
});

test('自定义目标保留原文不误回退就业', async () => {
  const r = await fetch(`${BASE}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { courses: '高等数学、C语言', goal: '转机器人方向', grade: '大一', weeklyHours: 10 }, engine: 'rule' }) });
  const j = await r.json();
  assert.equal(j.plan.goalLabel, '转机器人方向');
  assert.ok(j.plan.phases.length >= 3);
});

test('css/js 协商缓存命中返回 304', async () => {
  const first = await fetch(`${BASE}/css/app.css`);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-cache');
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const second = await fetch(`${BASE}/css/app.css`, { headers: { 'If-None-Match': etag } });
  assert.equal(second.status, 304);
});