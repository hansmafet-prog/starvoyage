import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePlan } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';
import {
  calculateTaskProgress,
  clearProfileDraft,
  createStoredPlan,
  deleteStoredPlan,
  getActiveStoredPlan,
  getTaskId,
  readPlannerState,
  readProfileDraft,
  saveProfileDraft,
  setActiveStoredPlan,
  updateStoredPlan
} from '../src/storage.js';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
}

const meta = { engine: 'rule', requestedEngine: 'rule', fallback: false, message: '当前为本地规则生成' };

test('空存储、损坏 JSON 和读取异常均返回安全的空状态', () => {
  assert.deepEqual(readPlannerState(null), { activePlanId: null, plans: [] });
  assert.deepEqual(readPlannerState(createStorage({ 'zhiya.planner.v2': '{bad json' })), { activePlanId: null, plans: [] });
  assert.deepEqual(readPlannerState(createStorage({ 'zhiya.planner.v2': '{}' })), { activePlanId: null, plans: [] });
  const broken = { getItem() { throw new Error('禁止访问'); } };
  assert.deepEqual(readPlannerState(broken), { activePlanId: null, plans: [] });
});

test('创建多份规划后可持久化、切换并恢复当前规划', () => {
  const storage = createStorage();
  const first = createStoredPlan(generatePlan(sampleProfile), meta, storage);
  const second = createStoredPlan(generatePlan({ ...sampleProfile, goal: '升学' }), { ...meta, requestedEngine: 'rule' }, storage);

  assert.equal(first.persisted, true);
  assert.equal(second.persisted, true);
  assert.match(first.record.id, /.+/, '每份规划必须生成可用 ID');
  assert.notEqual(first.record.id, second.record.id);
  assert.equal(second.record.title, '计算机科学与技术 · 升学方向');
  assert.deepEqual(second.record.completedTasks, {});
  assert.equal(second.record.review, '');
  assert.equal(readPlannerState(storage).plans.length, 2);
  assert.equal(getActiveStoredPlan(storage).id, second.record.id);

  assert.equal(setActiveStoredPlan(first.record.id, storage).id, first.record.id);
  assert.equal(getActiveStoredPlan(storage).id, first.record.id);
  assert.equal(setActiveStoredPlan('不存在的规划', storage), null);
  assert.equal(getActiveStoredPlan(storage), null);
  assert.ok(storage.values.get('zhiya.planner.v2').includes(first.record.id), '切换结果必须写入 localStorage');
});

test('任务勾选和本周复盘更新后可重新读取且进度计算准确', () => {
  const storage = createStorage();
  const { record } = createStoredPlan(generatePlan(sampleProfile), meta, storage);
  const completedTasks = {
    [getTaskId(0, 0)]: true,
    [getTaskId(1, 1)]: true,
    [getTaskId(2, 2)]: false,
    'phase-9-task-9': true
  };
  const updated = updateStoredPlan(record.id, { completedTasks, review: '本周完成两项任务' }, storage);

  assert.equal(updated.persisted, true);
  assert.equal(updated.record.review, '本周完成两项任务');
  assert.deepEqual(calculateTaskProgress(updated.record.plan, updated.record.completedTasks), { completed: 2, total: 9, percent: 22 });
  const restored = getActiveStoredPlan(storage);
  assert.equal(restored.review, '本周完成两项任务');
  assert.equal(restored.completedTasks[getTaskId(0, 0)], true);
  assert.equal(calculateTaskProgress(restored.plan, restored.completedTasks).completed, 2);
  assert.deepEqual(calculateTaskProgress({ phases: [] }, {}), { completed: 0, total: 0, percent: 0 });
});

test('删除当前规划后激活下一份，删除全部后状态为空', () => {
  const storage = createStorage();
  const first = createStoredPlan(generatePlan(sampleProfile), meta, storage).record;
  const second = createStoredPlan(generatePlan(sampleProfile), meta, storage).record;

  const nonActiveDeletion = deleteStoredPlan(first.id, storage);
  assert.equal(nonActiveDeletion.persisted, true);
  assert.deepEqual(nonActiveDeletion.state.plans.map((item) => item.id), [second.id]);
  assert.equal(nonActiveDeletion.state.activePlanId, second.id);

  const activeDeletion = deleteStoredPlan(second.id, storage);
  assert.deepEqual(activeDeletion.state, { activePlanId: null, plans: [] });
  assert.equal(getActiveStoredPlan(storage), null);
  assert.deepEqual(deleteStoredPlan('不存在', null).state, { activePlanId: null, plans: [] });
});

test('最多保留 30 份规划并淘汰最旧记录', () => {
  const storage = createStorage();
  let oldestId;
  let newestId;
  for (let index = 0; index < 31; index += 1) {
    const { record } = createStoredPlan(generatePlan({ ...sampleProfile, notes: `第 ${index} 份` }), meta, storage);
    if (index === 0) oldestId = record.id;
    newestId = record.id;
  }
  const state = readPlannerState(storage);
  assert.equal(state.plans.length, 30);
  assert.equal(state.activePlanId, newestId);
  assert.equal(state.plans.some((item) => item.id === oldestId), false);
  assert.equal(state.plans[0].id, newestId);
});

test('读取时过滤无效记录并补齐旧记录缺省字段', () => {
  const storage = createStorage();
  const raw = {
    activePlanId: 'missing',
    plans: [
      { id: 'invalid' },
      { id: 'valid', plan: generatePlan(sampleProfile), createdAt: '2026-01-01T00:00:00.000Z' }
    ]
  };
  storage.setItem('zhiya.planner.v2', JSON.stringify(raw));
  const state = readPlannerState(storage);
  assert.equal(state.plans.length, 1);
  assert.equal(state.activePlanId, 'valid');
  assert.equal(state.plans[0].title, '计算机科学与技术 · 就业');
  assert.equal(state.plans[0].updatedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(state.plans[0].meta.message, '当前为本地规则生成');
  assert.deepEqual(state.plans[0].completedTasks, {});
  assert.equal(state.plans[0].review, '');
});

test('存储写入失败时返回内存结果并明确标记未持久化', () => {
  const storage = createStorage();
  const { record } = createStoredPlan(generatePlan(sampleProfile), meta, storage);
  storage.setItem = () => { throw new Error('配额已满'); };

  const updated = updateStoredPlan(record.id, { review: '仅页面暂存' }, storage);
  assert.equal(updated.persisted, false);
  assert.equal(updated.record.review, '仅页面暂存');
  const removed = deleteStoredPlan(record.id, storage);
  assert.equal(removed.persisted, false);
  assert.equal(removed.state.plans.length, 0);
  assert.equal(setActiveStoredPlan(record.id, storage).id, record.id);
  assert.equal(saveProfileDraft(sampleProfile, 'rule', storage), false);
  assert.deepEqual(updateStoredPlan('不存在', { review: 'x' }, storage), { record: null, persisted: false });
  assert.equal(createStoredPlan(generatePlan(sampleProfile), meta, null).persisted, false);
});

test('表单草稿支持保存、读取、清除及异常回退', () => {
  const storage = createStorage();
  assert.equal(saveProfileDraft(sampleProfile, 'model', storage), true);
  assert.deepEqual(readProfileDraft(storage), { profile: sampleProfile, engine: 'model' });
  assert.ok(storage.values.get('zhiya.planner.draft.v2').includes('计算机科学与技术'));
  assert.equal(clearProfileDraft(storage), true);
  assert.equal(readProfileDraft(storage), null);

  assert.equal(saveProfileDraft(sampleProfile, 'unexpected', storage), true);
  assert.equal(readProfileDraft(storage).engine, 'rule');
  storage.setItem('zhiya.planner.draft.v2', '{bad');
  assert.equal(readProfileDraft(storage), null);
  storage.setItem('zhiya.planner.draft.v2', 'null');
  assert.equal(readProfileDraft(storage), null);
  assert.equal(readProfileDraft({ getItem() { throw new Error(' denied '); } }), null);
  assert.equal(readProfileDraft(null), null);
  assert.equal(saveProfileDraft(sampleProfile, 'rule', null), false);
  assert.equal(clearProfileDraft(null), false);
  assert.equal(clearProfileDraft({ removeItem() { throw new Error('denied'); } }), false);
});