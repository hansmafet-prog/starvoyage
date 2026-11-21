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
test('Dify 模式提交规定引擎并容错渲染完整工作流规划', async (t) => {
  const rawPlan = {
    analysis: '算法基础与就业目标存在差距',
    priorities: [{ name: '数据结构', weekly_hours: '5', reason: '算法薄弱', action: '完成专项练习' }],
    phases: [
      { weeks: '第1-2周', focus: '补基础', tasks: ['诊断基础'] },
      { weeks: '第3-6周', focus: '做项目', tasks: ['完成项目'] },
      { weeks: '第7-12周', focus: '促就业', tasks: ['模拟面试'] }
    ],
    weekly_template: '课程60%，项目25%，复盘15%',
    risks: ['避免并行任务过多']
  };
  const meta = { engine: 'dify', requestedEngine: 'dify', fallback: false, message: '当前由 Dify 智能体工作流生成' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ plan: rawPlan, meta })
  }));

  const result = await requestPlan(sampleProfile, 'dify');
  assert.equal(result.plan.profile.major, sampleProfile.major);
  assert.equal(result.plan.analysis[0].content, rawPlan.analysis);
  assert.equal(result.plan.priorities[0].weeklyHours, 5);
  assert.deepEqual(result.plan.phases.map((phase) => phase.weeks), ['第1-2周', '第3-6周', '第7-12周']);
  assert.equal(result.plan.weekly_template, rawPlan.weekly_template);
  assert.deepEqual(result.plan.risks, rawPlan.risks);
  assert.deepEqual(result.meta, meta);

  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, '/api/plan');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(options.body), { profile: sampleProfile, engine: 'dify' });
  assert.ok(options.signal instanceof AbortSignal);
});

test('Dify 服务端未配置密钥返回本地结果时保留明确回退提示', async (t) => {
  const expected = {
    plan: generatePlan(sampleProfile),
    meta: { engine: 'rule', requestedEngine: 'dify', fallback: true, message: 'AI 暂不可用，已用本地规则生成' }
  };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => expected }));
  const result = await requestPlan(sampleProfile, 'dify');
  assert.deepEqual(result, expected);
  assert.equal(result.meta.message, 'AI 暂不可用，已用本地规则生成');
});

test('Dify 浏览器请求设置 80 秒超时并在超时后本地回退', async (t) => {
  const timeoutMock = t.mock.method(AbortSignal, 'timeout', (milliseconds) => {
    assert.equal(milliseconds, 80000);
    return new AbortController().signal;
  });
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/plan');
    assert.ok(options.signal instanceof AbortSignal);
    throw new DOMException('请求超时', 'TimeoutError');
  });

  const result = await requestPlan(sampleProfile, 'dify');
  assert.equal(timeoutMock.mock.callCount(), 1);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.requestedEngine, 'dify');
  assert.equal(result.meta.fallback, true);
  assert.equal(result.meta.message, 'AI 暂不可用，已用本地规则生成');
  assert.deepEqual(result.plan, generatePlan(sampleProfile));
});

test('Dify 非 2xx、缺少元信息、未知引擎及无效本地结构均安全回退', async (t) => {
  const responses = [
    { ok: false, status: 503 },
    { ok: true, json: async () => ({ plan: {} }) },
    { ok: true, json: async () => ({ plan: {}, meta: { engine: 'unknown' } }) },
    { ok: true, json: async () => ({ plan: { profile: {}, phases: [], priorities: [] }, meta: { engine: 'rule' } }) }
  ];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => responses[0]);
  for (const response of responses) {
    fetchMock.mock.mockImplementation(async () => response);
    const result = await requestPlan(sampleProfile, 'dify');
    assert.equal(result.meta.engine, 'rule');
    assert.equal(result.meta.fallback, true);
    assert.equal(result.meta.message, 'AI 暂不可用，已用本地规则生成');
    assert.equal(result.plan.phases.length, 3);
    assert.equal(result.plan.profile.major, sampleProfile.major);
  }
  assert.equal(fetchMock.mock.callCount(), responses.length);
});