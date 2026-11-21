import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStreak, getGamificationState, getLevelProgress, getLocalDateKey, recordTaskCompletion } from '../src/gamification.js';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    }
  };
}

function offsetDate(now, days) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  return getLocalDateKey(date);
}

test('空存储、损坏数据和读取异常均返回零经验安全状态', () => {
  const empty = getGamificationState(null);
  assert.deepEqual(empty, {
    xp: 0,
    rewardedTasks: {},
    activityDates: [],
    level: 1,
    currentLevelXp: 0,
    remainingXp: 100,
    percent: 0,
    streak: 0
  });
  assert.deepEqual(getGamificationState(createStorage({ 'zhiya.gamification.v1': '{bad' })), empty);
  assert.deepEqual(getGamificationState({ getItem() { throw new Error('禁止访问'); } }), empty);
  assert.deepEqual(getGamificationState(), empty);

  const invalid = createStorage({
    'zhiya.gamification.v1': JSON.stringify({ xp: -20, rewardedTasks: 'invalid', activityDates: ['bad', '2026-01-01'] })
  });
  const state = getGamificationState(invalid);
  assert.equal(state.xp, 0);
  assert.deepEqual(state.rewardedTasks, {});
  assert.deepEqual(state.activityDates, ['2026-01-01']);
});

test('等级经验在 99、100、110 XP 等边界正确计算且拒绝无效数值', () => {
  assert.deepEqual(getLevelProgress(0), { xp: 0, level: 1, currentLevelXp: 0, remainingXp: 100, percent: 0 });
  assert.deepEqual(getLevelProgress(99), { xp: 99, level: 1, currentLevelXp: 99, remainingXp: 1, percent: 99 });
  assert.deepEqual(getLevelProgress(100), { xp: 100, level: 2, currentLevelXp: 0, remainingXp: 100, percent: 0 });
  assert.deepEqual(getLevelProgress(110.9), { xp: 110, level: 2, currentLevelXp: 10, remainingXp: 90, percent: 10 });
  assert.deepEqual(getLevelProgress(-10), getLevelProgress(0));
  assert.deepEqual(getLevelProgress(Number.NaN), getLevelProgress(0));
});

test('本地日期键和连续打卡正确处理今天、昨天、重复日期及间断', () => {
  const now = new Date(2026, 5, 15, 12, 30);
  const today = getLocalDateKey(now);
  const yesterday = offsetDate(now, -1);
  const twoDaysAgo = offsetDate(now, -2);
  const threeDaysAgo = offsetDate(now, -3);
  assert.equal(today, '2026-06-15');
  assert.equal(getLocalDateKey(new Date(2026, 0, 2, 8)), '2026-01-02');
  assert.equal(calculateStreak([], now), 0);
  assert.equal(calculateStreak([today], now), 1);
  assert.equal(calculateStreak([yesterday], now), 1);
  assert.equal(calculateStreak([twoDaysAgo, yesterday, today, today], now), 3);
  assert.equal(calculateStreak([threeDaysAgo, twoDaysAgo, today], now), 1);
  assert.equal(calculateStreak([twoDaysAgo], now), 0);
});

test('唯一任务首次完成奖励 10 XP，重复勾选不刷经验且连续两天累计 streak', () => {
  const storage = createStorage();
  const yesterday = new Date(2026, 5, 14, 20);
  const today = new Date(2026, 5, 15, 8);
  const first = recordTaskCompletion('plan-1', 'task-1', storage, yesterday);
  assert.equal(first.awarded, true);
  assert.equal(first.persisted, true);
  assert.equal(first.xp, 10);
  assert.equal(first.level, 1);
  assert.equal(first.streak, 1);

  const second = recordTaskCompletion('plan-1', 'task-2', storage, today);
  assert.equal(second.xp, 20);
  assert.equal(second.streak, 2);
  assert.deepEqual(second.activityDates, ['2026-06-14', '2026-06-15']);

  const repeated = recordTaskCompletion('plan-1', 'task-2', storage, today);
  assert.equal(repeated.awarded, false);
  assert.equal(repeated.xp, 20);
  assert.equal(repeated.streak, 2);
  const saved = JSON.parse(storage.values.get('zhiya.gamification.v1'));
  assert.equal(saved.rewardedTasks['plan-1:task-1'], true);
  assert.equal(saved.rewardedTasks['plan-1:task-2'], true);
});

test('完成十个不同任务升至二级并保存准确的等级进度', () => {
  const storage = createStorage();
  const now = new Date(2026, 5, 15, 8);
  let state;
  for (let index = 0; index < 10; index += 1) {
    state = recordTaskCompletion('plan-level', `task-${index}`, storage, now);
  }
  assert.equal(state.xp, 100);
  assert.equal(state.level, 2);
  assert.equal(state.currentLevelXp, 0);
  assert.equal(state.percent, 0);
  assert.equal(state.remainingXp, 100);
  assert.equal(Object.keys(state.rewardedTasks).length, 10);
  assert.equal(getGamificationState(storage).xp, 100);
});

test('存储不可用或写入失败时仍返回本次内存结果并明确持久化状态', () => {
  const now = new Date(2026, 5, 15, 8);
  const withoutStorage = recordTaskCompletion('plan', 'task', null, now);
  assert.equal(withoutStorage.xp, 10);
  assert.equal(withoutStorage.awarded, true);
  assert.equal(withoutStorage.persisted, false);

  const brokenWrite = { getItem() { return null; }, setItem() { throw new Error('配额已满'); } };
  const failed = recordTaskCompletion('plan', 'task', brokenWrite, now);
  assert.equal(failed.xp, 10);
  assert.equal(failed.persisted, false);
});