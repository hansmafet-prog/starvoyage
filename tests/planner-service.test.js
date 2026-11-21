import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlan } from '../src/server/planner-service.js';
import { generatePlan } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';

const configuredEnv = {
  HUAWEI_CLOUD_API_URL: 'https://model.example.test/v1/chat/completions',
  HUAWEI_CLOUD_API_KEY: 'test-only-key',
  HUAWEI_CLOUD_MODEL: 'test-model'
};

test('默认及未知引擎使用规则规划，即使配置模型也不调用网络', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('不应请求模型'); });
  const defaultResult = await createPlan(sampleProfile, 'rule', configuredEnv);
  const unknownResult = await createPlan(sampleProfile, 'unknown', configuredEnv);
  assert.equal(defaultResult.meta.engine, 'rule');
  assert.equal(defaultResult.meta.fallback, false);
  assert.equal(defaultResult.meta.message, '当前为本地规则生成');
  assert.equal(defaultResult.plan.phases.length, 3);
  assert.equal(unknownResult.meta.requestedEngine, 'rule');
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('模型配置缺失或只有空白时自动回退并给出页面提示', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('不应请求模型'); });
  for (const env of [{}, { ...configuredEnv, HUAWEI_CLOUD_API_KEY: ' ' }]) {
    const result = await createPlan(sampleProfile, 'model', env);
    assert.equal(result.meta.engine, 'rule');
    assert.equal(result.meta.requestedEngine, 'model');
    assert.equal(result.meta.fallback, true);
    assert.match(result.meta.message, /当前为本地规则生成/);
    assert.equal(result.plan.priorities.length > 0, true);
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('模型调用成功时返回模型增强结果和准确元信息', async (t) => {
  const nextSteps = ['模型建议一', '模型建议二', '模型建议三', '模型建议四'];
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({ nextSteps }) } }] })
  }));
  const result = await createPlan(sampleProfile, 'model', configuredEnv);
  assert.equal(result.meta.engine, 'model');
  assert.equal(result.meta.fallback, false);
  assert.equal(result.meta.message, '当前由华为云大模型增强生成');
  assert.deepEqual(result.plan.nextSteps, nextSteps);
});

test('模型网络异常时自动回退到同一规则规划', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('服务不可达'); });
  const result = await createPlan(sampleProfile, 'model', configuredEnv);
  const ruleResult = await createPlan(sampleProfile, 'rule', configuredEnv);
  assert.deepEqual(result.plan, ruleResult.plan);
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.fallback, true);
  assert.match(result.meta.message, /模型服务暂不可用，当前为本地规则生成/);
});
test('Dify 密钥缺失或空白时自动回退且不发起外部请求', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('不应请求 Dify'); });
  for (const env of [{}, { DIFY_API_KEY: ' ' }, configuredEnv]) {
    const result = await createPlan(sampleProfile, 'dify', env);
    assert.equal(result.meta.engine, 'rule');
    assert.equal(result.meta.requestedEngine, 'dify');
    assert.equal(result.meta.fallback, true);
    assert.equal(result.meta.message, 'AI 暂不可用，已用本地规则生成');
    assert.deepEqual(result.plan, generatePlan(sampleProfile));
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('Dify 工作流成功时透传规划并返回准确元信息', async (t) => {
  const rawPlan = { analysis: '智能体分析', priorities: [], phases: [], weekly_template: '模板', risks: ['风险'] };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ status: 'succeeded', outputs: { plan: JSON.stringify(rawPlan) } })
  }));
  const env = { DIFY_API_KEY: 'server-only-key', DIFY_BASE_URL: 'https://dify.example.test/v1' };
  const result = await createPlan(sampleProfile, 'dify', env);
  assert.deepEqual(result.plan, rawPlan);
  assert.deepEqual(result.meta, {
    engine: 'dify', requestedEngine: 'dify', fallback: false, message: '当前由 Dify 智能体工作流生成'
  });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(JSON.stringify(result).includes('server-only-key'), false);
});

test('Dify 工作流失败或输出损坏时回退到同一规则规划', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ status: 'succeeded', outputs: { plan: '{broken' } })
  }));
  const env = { DIFY_API_KEY: 'server-only-key' };
  const result = await createPlan(sampleProfile, 'dify', env);
  const ruleResult = await createPlan(sampleProfile, 'rule', env);
  assert.deepEqual(result.plan, ruleResult.plan);
  assert.equal(result.meta.engine, 'rule');
  assert.equal(result.meta.fallback, true);
  assert.equal(result.meta.message, 'AI 暂不可用，已用本地规则生成');
  assert.equal(fetchMock.mock.callCount(), 1);
});