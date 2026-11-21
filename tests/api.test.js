import test from 'node:test';
import assert from 'node:assert/strict';
import { requestPlan } from '../src/api.js';
import { generatePlan } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';

test('默认规则及未知引擎均在浏览器本地生成且不发起网络请求', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('规则模式不应调用 fetch');
  });
  const defaultResult = await requestPlan(sampleProfile);
  const unknownResult = await requestPlan(sampleProfile, 'unexpected');

  assert.equal(defaultResult.meta.engine, 'rule');
  assert.equal(defaultResult.meta.fallback, false);
  assert.equal(defaultResult.meta.message, '当前为本地规则生成');
  assert.equal(defaultResult.plan.profile.major, sampleProfile.major);
  assert.equal(unknownResult.meta.requestedEngine, 'rule');
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('模型模式向规划接口发送正确参数并采用有效模型结果', async (t) => {
  const expected = {
    plan: generatePlan(sampleProfile),
    meta: { engine: 'model', requestedEngine: 'model', fallback: false, message: '当前由华为云大模型增强生成' }
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => ({
    ok: true,
    json: async () => expected,
    request: { url, options }
  }));

  const result = await requestPlan(sampleProfile, 'model');
  assert.deepEqual(result, expected);
  assert.equal(fetchMock.mock.callCount(), 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, '/api/plan');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(options.body), { profile: sampleProfile, engine: 'model' });
});

test('模型接口返回非 2xx 时回退到完整本地规划', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503 }));
  const result = await requestPlan(sampleProfile, 'model');
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.requestedEngine, 'model');
  assert.equal(result.meta.fallback, true);
  assert.match(result.meta.message, /当前为本地规则生成/);
  assert.equal(result.plan.phases.length, 3);
});

test('模型接口网络异常时回退且保留用户资料', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('网络中断'); });
  const result = await requestPlan(sampleProfile, 'model');
  assert.equal(result.meta.fallback, true);
  assert.equal(result.plan.profile.goal, sampleProfile.goal);
  assert.deepEqual(result.plan.courses, ['高等数学', '数据结构', '大学英语', '数据库原理', '程序设计']);
});

test('模型接口返回无效规划结构时回退', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ plan: { profile: {}, phases: [], priorities: [] }, meta: { engine: 'model' } })
  }));
  const result = await requestPlan(sampleProfile, 'model');
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.fallback, true);
  assert.equal(result.plan.priorities.length > 0, true);
});

test('模型接口返回非 JSON 时回退', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => { throw new SyntaxError('invalid json'); }
  }));
  const result = await requestPlan(sampleProfile, 'model');
  assert.equal(result.meta.fallback, true);
  assert.match(result.meta.message, /规划服务不可用/);
});