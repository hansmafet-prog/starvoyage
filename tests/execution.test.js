/* ===== 星航 v0.5 · 执行侧纯函数单测（focus / dates / stats） ===== */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ACTUAL_SECONDS, MIN_EFFECTIVE_SECONDS, remainingSeconds, actualFocusSeconds,
  resolveOutcome, restoreDecision, buildFinalSession, effectiveFocusSeconds,
  pauseSnapshot, resumeSnapshot, tickSnapshot, createSnapshot, remainingBreakSeconds
} from '../src/focus.js';
import {
  addDays, mondayOf, weekRange, monthRange, previousRange, rangeDayCount,
  diffDays, parseIsoDate, resolveSessionDay, addMonths
} from '../src/dates.js';
import {
  normalizePercent, allocateMinutes, buildPieSlices, mergeWeekdayIntervals,
  allocatableMinutes, tasksOfWeek, buildRangeContext, rangeMetrics, streakDays,
  planVsActual, compareToPrevious, effectiveByDay, buildReviewCsv, distributionByGoal,
  UNALLOCATED_KEY, QUADRANTS
} from '../src/stats.js';

const T0 = Date.UTC(2026, 10, 20, 8, 0, 0); // 2026-11-20 16:00 本地(+8)
const snap = (over = {}) => ({
  id: 's1', taskId: null, goalId: null, plannedMinutes: 25,
  startedAt: new Date(T0).toISOString(), endsAtMs: T0 + 25 * 60000,
  pausedTotalMs: 0, pausedAtMs: null, lastObservedRemainingSec: 25 * 60, ...over
});
const sess = (day, outcome, actualSeconds, extra = {}) => ({
  id: Math.random().toString(36).slice(2), taskId: null, goalId: null,
  startedAt: `${day}T10:00:00`, endedAt: `${day}T10:30:00`,
  plannedMinutes: 25, actualSeconds, outcome, ...extra
});

/* ---------- dates ---------- */
test('mondayOf：周日归到本周一', () => assert.equal(mondayOf('2026-11-22'), '2026-11-16'));
test('weekRange：跨月周正确', () => assert.deepEqual(weekRange('2026-11-30'), { start: '2026-11-30', end: '2026-12-06' }));
test('monthRange：闰年二月29天', () => assert.deepEqual(monthRange('2028-02-10'), { start: '2028-02-01', end: '2028-02-29' }));
test('previousRange：月的前一月', () => assert.deepEqual(previousRange(monthRange('2026-03-15'), 'month'), { start: '2026-02-01', end: '2026-02-28' }));
test('addDays：跨年', () => assert.equal(addDays('2026-12-31', 1), '2027-01-01'));
test('addMonths：月末夹取', () => assert.equal(addMonths('2026-01-31', 1), '2026-02-28'));
test('diffDays 与 rangeDayCount', () => { assert.equal(diffDays('2026-11-16', '2026-11-22'), 6); assert.equal(rangeDayCount(weekRange('2026-11-20')), 7); });
test('parseIsoDate：非法日期拒绝', () => { assert.equal(parseIsoDate('2026-02-30'), null); assert.equal(parseIsoDate('2026-13-01'), null); assert.ok(parseIsoDate('2026-11-22')); });
test('resolveSessionDay：本地日键', () => assert.equal(resolveSessionDay(new Date(2026, 10, 22, 23, 59).toISOString()), '2026-11-22'));

/* ---------- focus 快照 ---------- */
test('remainingSeconds：暂停时以暂停时刻为基准', () => {
  const s = snap({ pausedAtMs: T0 + 10 * 60000 });
  assert.equal(remainingSeconds(s, T0 + 60 * 60000), 15 * 60);
});
test('actualFocusSeconds：扣除暂停总量', () => {
  const s = snap({ pausedTotalMs: 5 * 60000 });
  assert.equal(actualFocusSeconds(s, T0 + 25 * 60000), 20 * 60);
});
test('restoreDecision：时钟回拨→中断', () => {
  assert.deepEqual(restoreDecision(snap(), T0 - 1000), { kind: 'interrupt', reason: '检测到系统时间回拨' });
});
test('restoreDecision：剩余异常增大→中断', () => {
  const s = snap({ lastObservedRemainingSec: 10 * 60 });
  assert.equal(restoreDecision(s, T0 + 60000).kind, 'interrupt'); // 剩余24分 > 10分+60秒
});
test('restoreDecision：暂停中→继续', () => {
  assert.deepEqual(restoreDecision(snap({ pausedAtMs: T0 + 60000 }), T0 + 99 * 60000), { kind: 'continue' });
});
test('restoreDecision：离开期间到期→补记完成', () => {
  assert.deepEqual(restoreDecision(snap(), T0 + 30 * 60000), { kind: 'finalizeComplete' });
});
test('restoreDecision：结构损坏→中断', () => {
  assert.equal(restoreDecision(snap({ endsAtMs: NaN }), T0).kind, 'interrupt');
});
test('resolveOutcome：放弃/异常/自动判定', () => {
  assert.equal(resolveOutcome({ snapshot: snap(), nowMs: T0, endedBy: 'abandon' }), '放弃');
  assert.equal(resolveOutcome({ snapshot: snap(), nowMs: T0, endedBy: 'anomaly' }), '中断');
  assert.equal(resolveOutcome({ snapshot: snap(), nowMs: T0 + 25 * 60000, endedBy: 'auto' }), '完成');
  assert.equal(resolveOutcome({ snapshot: snap(), nowMs: T0 + 60000, endedBy: 'auto' }), '中断');
});
test('buildFinalSession：完成按规划时长封顶', () => {
  const f = buildFinalSession(snap(), T0 + 40 * 60000, '完成');
  assert.equal(f.actualSeconds, 25 * 60);
  assert.equal(f.outcome, '完成');
});
test('pause/resume：结束时刻顺延暂停量', () => {
  const p = pauseSnapshot(snap(), T0 + 5 * 60000);
  const r = resumeSnapshot(p, T0 + 9 * 60000);
  assert.equal(r.pausedTotalMs, 4 * 60000);
  assert.equal(r.endsAtMs, T0 + 25 * 60000 + 4 * 60000);
  assert.equal(r.pausedAtMs, null);
});
test('tickSnapshot：刷新观察值', () => {
  assert.equal(tickSnapshot(snap(), T0 + 60000).lastObservedRemainingSec, 24 * 60);
});
test('createSnapshot：分钟夹取1-180', () => {
  assert.equal(createSnapshot({ id: 'x', plannedMinutes: 999, nowMs: T0 }).plannedMinutes, 180);
  assert.equal(createSnapshot({ id: 'x', plannedMinutes: 0, nowMs: T0 }).plannedMinutes, 1);
});
test('remainingBreakSeconds：向上取整且非负', () => {
  assert.equal(remainingBreakSeconds(T0 + 1500, T0), 2);
  assert.equal(remainingBreakSeconds(T0 - 1, T0), 0);
});

/* ---------- 有效专注纪律 ---------- */
test('有效专注：完成且≥5分钟才计入', () => {
  const r = effectiveFocusSeconds([sess('2026-11-20', '完成', 299), sess('2026-11-20', '完成', 300)]);
  assert.equal(r.effectiveSeconds, 300);
  assert.equal(MIN_EFFECTIVE_SECONDS, 300);
});
test('有效专注：放弃/中断只计中断次数', () => {
  const r = effectiveFocusSeconds([sess('2026-11-20', '放弃', 600), sess('2026-11-20', '中断', 600), sess('2026-11-20', '完成', 1500)]);
  assert.equal(r.effectiveSeconds, 1500);
  assert.equal(r.interruptionCount, 2);
});
test('有效专注：脏数据与超上限跳过', () => {
  const r = effectiveFocusSeconds([null, sess('2026-11-20', '完成', -5), sess('2026-11-20', '完成', MAX_ACTUAL_SECONDS + 1), sess('2026-11-20', '完成', 1.5), sess('2026-11-20', '完成', 600)]);
  assert.equal(r.effectiveSeconds, 600);
});

/* ---------- 分配与环图 ---------- */
test('mergeWeekdayIntervals：重叠区间合并', () => {
  const merged = mergeWeekdayIntervals([
    { weekday: 1, startMinute: 480, endMinute: 600 },
    { weekday: 1, startMinute: 590, endMinute: 700 },
    { weekday: 2, startMinute: 0, endMinute: 60 }
  ], 1);
  assert.deepEqual(merged, [{ start: 480, end: 700 }]);
});
test('allocatableMinutes：周10080扣固定与留白', () => {
  assert.equal(allocatableMinutes([], 480), 10080 - 3360);
  assert.equal(allocatableMinutes([{ weekday: 0, startMinute: 0, endMinute: 1440 }], 0), 10080 - 1440);
});
test('allocateMinutes：超排标记与未分配', () => {
  const tasks = [{ id: 't1', goalId: 'g1', dueDate: '2026-11-18', estimatedMinutes: 9000 }];
  const r = allocateMinutes({ tasks, weekStart: '2026-11-16', dailyBufferMinutes: 480 });
  assert.equal(r.overcrowded, true);
  assert.equal(buildPieSlices(r).some((s) => s.key === UNALLOCATED_KEY), false);
  const ok = allocateMinutes({ tasks: [{ id: 't1', goalId: 'g1', dueDate: '2026-11-18', estimatedMinutes: 60 }], weekStart: '2026-11-16', dailyBufferMinutes: 480 });
  assert.equal(ok.overcrowded, false);
  assert.equal(buildPieSlices(ok).at(-1).key, UNALLOCATED_KEY);
});
test('tasksOfWeek：只取本周到期', () => {
  const tasks = [{ id: 'a', dueDate: '2026-11-16' }, { id: 'b', dueDate: '2026-11-23' }];
  assert.deepEqual(tasksOfWeek(tasks, '2026-11-16').map((t) => t.id), ['a']);
});
test('normalizePercent：三等分凑整100且最大扇区补差', () => {
  const p = normalizePercent([{ key: 'a', minutes: 1 }, { key: 'b', minutes: 1 }, { key: 'c', minutes: 1 }]);
  assert.equal(p.reduce((s, x) => s + x.percent, 0), 100);
  assert.deepEqual(p.map((x) => x.percent), [34, 33, 33]);
});
test('normalizePercent：空与零总量', () => {
  assert.deepEqual(normalizePercent([]), []);
  assert.deepEqual(normalizePercent([{ key: 'a', minutes: 0 }]), []);
});

/* ---------- 复盘 ---------- */
const data = {
  goals: [{ id: 'g1', title: '高数90+' }, { id: 'g2', title: '四级' }],
  tasks: [
    { id: 't1', goalId: 'g1', dueDate: '2026-11-18', estimatedMinutes: 120, done: true },
    { id: 't2', goalId: 'g1', dueDate: '2026-11-19', estimatedMinutes: 60, done: false }
  ],
  focusSessions: [
    sess('2026-11-18', '完成', 3600, { goalId: 'g1' }),
    sess('2026-11-19', '完成', 1800, { goalId: 'g2' }),
    sess('2026-11-19', '放弃', 600, { goalId: 'g1' }),
    sess('2026-11-10', '完成', 7200, { goalId: 'g1' })
  ]
};
test('buildRangeContext：周范围与上期', () => {
  const ctx = buildRangeContext('week', '2026-11-20');
  assert.equal(ctx.start, '2026-11-16'); assert.equal(ctx.end, '2026-11-22');
  assert.deepEqual(ctx.previous, { start: '2026-11-09', end: '2026-11-15' });
});
test('rangeMetrics：完成率/日均/中断', () => {
  const m = rangeMetrics(buildRangeContext('week', '2026-11-20'), data);
  assert.equal(m.effectiveSeconds, 5400);
  assert.equal(m.interruptionCount, 1);
  assert.equal(m.taskCompletionRate.numerator, 1);
  assert.equal(Math.round(m.dailyAvgMinutes), 13); // 90分钟/7天
});
test('rangeMetrics：无任务完成率null', () => {
  const m = rangeMetrics(buildRangeContext('day', '2026-11-21'), data);
  assert.equal(m.taskCompletionRate.ratio, null);
});
test('streakDays：连续达标与断点', () => {
  const d = { focusSessions: [sess('2026-11-20', '完成', 7200), sess('2026-11-19', '完成', 7200), sess('2026-11-17', '完成', 7200)] };
  assert.equal(streakDays(d, '2026-11-20', 120), 2);
  assert.equal(streakDays(d, '2026-11-20', 0), null);
});
test('planVsActual：无计划时百分比null', () => {
  const pv = planVsActual(buildRangeContext('day', '2026-11-21'), data);
  assert.equal(pv.plannedMinutes, 0);
  assert.equal(pv.deltaPercent, null);
});
test('compareToPrevious：上期0→null', () => {
  assert.equal(compareToPrevious(100, 0).deltaPercent, null);
  assert.equal(compareToPrevious(150, 100).deltaPercent, 50);
});
test('effectiveByDay：补零天', () => {
  const days = effectiveByDay(data, '2026-11-16', '2026-11-22');
  assert.equal(days.length, 7);
  assert.equal(days.find((d) => d.day === '2026-11-17').seconds, 0);
  assert.equal(days.find((d) => d.day === '2026-11-18').seconds, 3600);
});
test('distributionByGoal：按投入降序', () => {
  const dist = distributionByGoal(data.focusSessions, data);
  assert.equal(dist[0].label, '高数90+');
  assert.equal(dist[0].minutes, 180); // (3600+7200)/60，放弃不计
});
test('buildReviewCsv：BOM+转义+合计字段', () => {
  const ctx = buildRangeContext('week', '2026-11-20');
  const csv = buildReviewCsv(ctx, rangeMetrics(ctx, data), data);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('按周'));
  assert.ok(csv.includes('50%'));
  const tricky = buildReviewCsv(ctx, rangeMetrics(ctx, data), { ...data, goals: [{ id: 'g1', title: '高数, "冲刺"' }] });
  assert.ok(tricky.includes('"高数, ""冲刺"" 1.0 小时；'));
});
test('QUADRANTS：四象限顺序固定', () => assert.deepEqual(QUADRANTS, ['重要且紧急', '重要不紧急', '紧急不重要', '不重要不紧急']));