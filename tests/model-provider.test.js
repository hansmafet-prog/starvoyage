import test from 'node:test';
import assert from 'node:assert/strict';
import { generateModelPlan, hasModelConfiguration } from '../src/server/model-provider.js';
import { generatePlan } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';

const configuredEnv = {
  HUAWEI_CLOUD_API_URL: 'https://model.example.test/v1/chat/completions',
  HUAWEI_CLOUD_API_KEY: 'test-only-key',
  HUAWEI_CLOUD_MODEL: 'test-model'
};

test('模型配置必须三项齐全且不能只有空白字符', () => {
  assert.equal(hasModelConfiguration(configuredEnv), true);
  assert.equal(hasModelConfiguration({}), false);
  assert.equal(hasModelConfiguration({ ...configuredEnv, HUAWEI_CLOUD_API_KEY: '' }), false);
  assert.equal(hasModelConfiguration({ ...configuredEnv, HUAWEI_CLOUD_MODEL: '   ' }), false);
  assert.equal(hasModelConfiguration({ ...configuredEnv, HUAWEI_CLOUD_API_URL: undefined }), false);
});

test('未配置模型时在发起网络请求前明确失败', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
  await assert.rejects(generateModelPlan(sampleProfile, generatePlan(sampleProfile), {}), /模型服务未配置/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('成功调用 OpenAI 兼容接口并规范化 Markdown JSON 响应', async (t) => {
  const basePlan = generatePlan(sampleProfile);
  const payload = {
    analysis: basePlan.analysis.map((_, index) => ({ title: `模型分析${index}`, content: `分析内容${index}` })),
    priorities: basePlan.priorities.map((_, index) => ({ reason: `模型原因${index}`, action: `模型行动${index}` })),
    phases: basePlan.phases.map((_, index) => ({ focus: `模型重点${index}`, tasks: [`任务${index}-1`, `任务${index}-2`, `任务${index}-3`], outcome: `成果${index}` })),
    nextSteps: ['下一步一', '下一步二', '下一步三', '下一步四']
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`` } }] })
  }));

  const plan = await generateModelPlan(sampleProfile, basePlan, configuredEnv);
  assert.equal(plan.analysis[0].title, '模型分析0');
  assert.equal(plan.priorities[0].action, '模型行动0');
  assert.deepEqual(plan.phases[2].tasks, ['任务2-1', '任务2-2', '任务2-3']);
  assert.deepEqual(plan.nextSteps, payload.nextSteps);
  assert.equal(plan.profile.major, basePlan.profile.major, '模型不得改变规则引擎保存的用户资料');
  assert.notDeepEqual(basePlan.nextSteps, payload.nextSteps, '不得修改输入的规则规划');

  assert.equal(fetchMock.mock.callCount(), 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, configuredEnv.HUAWEI_CLOUD_API_URL);
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, 'Bearer test-only-key');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.ok(options.signal instanceof AbortSignal);
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'test-model');
  assert.equal(body.temperature, 0.3);
  assert.equal(body.messages[0].role, 'system');
  assert.deepEqual(JSON.parse(body.messages[1].content), { profile: sampleProfile, basePlan });
});

test('支持数组形式消息内容，并对缺字段和错误数组长度使用规则结果', async (t) => {
  const basePlan = generatePlan(sampleProfile);
  const payload = { phases: [{ tasks: ['只有一条'] }], nextSteps: ['数量不足'] };
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: [{ text: JSON.stringify(payload) }, {}] } }] })
  }));
  const plan = await generateModelPlan(sampleProfile, basePlan, configuredEnv);
  assert.deepEqual(plan.phases[0].tasks, basePlan.phases[0].tasks);
  assert.equal(plan.phases[0].focus, basePlan.phases[0].focus);
  assert.deepEqual(plan.nextSteps, basePlan.nextSteps);
  assert.equal(plan.analysis[0].content, basePlan.analysis[0].content);
});

test('模型服务非 2xx、网络错误和响应读取错误均向上抛出以触发服务回退', async (t) => {
  const basePlan = generatePlan(sampleProfile);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 429 }));
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), /模型服务请求失败/);

  fetchMock.mock.mockImplementation(async () => { throw new Error('连接失败'); });
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), /连接失败/);

  fetchMock.mock.mockImplementation(async () => ({ ok: true, json: async () => { throw new SyntaxError('bad response'); } }));
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), SyntaxError);
});

test('模型响应缺少文本、JSON 损坏或不是对象时均拒绝采用', async (t) => {
  const basePlan = generatePlan(sampleProfile);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ choices: [] }) }));
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), /模型响应缺少文本内容/);

  fetchMock.mock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: '{bad json' } }] })
  }));
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), SyntaxError);

  fetchMock.mock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify('plain text') } }] })
  }));
  await assert.rejects(generateModelPlan(sampleProfile, basePlan, configuredEnv), /不是有效对象/);
});