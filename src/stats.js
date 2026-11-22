/* ===== 星航 · 复盘统计 / 时间分配 / CSV（零依赖纯函数） =====
 * 移植自队友 Maltose- study-planner 的 src/lib/review.ts 与 timeAllocation.ts。
 * 纪律：百分比最大扇区补差恒合计 100；未分配扇区仅在不超排时出现；
 * 连续达标回看上限 3660 天；CSV 带 BOM、引号转义，Excel 直接打开不乱码。 */

import {
  addDays, dayRange, diffDays, monthRange, previousRange,
  rangeDayCount, resolveSessionDay, weekRange, planWeekDays
} from './dates.js';
import { effectiveFocusSeconds } from './focus.js';

const MINUTES_PER_DAY = 1440;
const MINUTES_PER_WEEK = MINUTES_PER_DAY * 7;
export const UNALLOCATED_KEY = 'unallocated';
export const UNALLOCATED_LABEL = '未分配';
export const QUADRANTS = ['重要且紧急', '重要不紧急', '紧急不重要', '不重要不紧急'];
const MAX_STREAK_LOOKBACK = 3660;

/* ---------- 时间分配 ---------- */
const clampBuffer = (v) => Number.isFinite(v) ? Math.min(MINUTES_PER_DAY, Math.max(0, Math.trunc(v))) : 0;

function isValidInterval(startMinute, endMinute) {
  return Number.isFinite(startMinute) && Number.isFinite(endMinute)
    && startMinute >= 0 && endMinute <= MINUTES_PER_DAY && endMinute > startMinute;
}

export function mergeWeekdayIntervals(events, weekday) {
  const sorted = (events || [])
    .filter((e) => e.weekday === weekday && isValidInterval(e.startMinute, e.endMinute))
    .map((e) => ({ start: e.startMinute, end: e.endMinute }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

export function weeklyFixedMinutes(events) {
  let total = 0;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    total += mergeWeekdayIntervals(events, weekday).reduce((s, i) => s + (i.end - i.start), 0);
  }
  return total;
}

export const allocatableMinutes = (events, dailyBufferMinutes) =>
  MINUTES_PER_WEEK - weeklyFixedMinutes(events) - clampBuffer(dailyBufferMinutes) * 7;

export function tasksOfWeek(tasks, weekStart) {
  const days = new Set(planWeekDays(weekStart));
  return (tasks || []).filter((t) => days.has(t.dueDate));
}

export function allocateMinutes({ tasks, weekStart, fixedEvents = [], dailyBufferMinutes = 0, goalTitles = {} }) {
  const weekTasks = tasksOfWeek(tasks, weekStart)
    .filter((t) => Number.isFinite(t.estimatedMinutes) && t.estimatedMinutes > 0);
  const allocatable = allocatableMinutes(fixedEvents, dailyBufferMinutes);
  const scheduled = weekTasks.reduce((s, t) => s + Math.trunc(t.estimatedMinutes), 0);
  const buckets = new Map();
  for (const task of weekTasks) {
    const key = task.goalId || 'unassigned';
    const label = task.goalId ? (goalTitles[task.goalId] || '未归属') : '未归属';
    const bucket = buckets.get(key) || { label, minutes: 0, taskIds: [] };
    bucket.minutes += Math.trunc(task.estimatedMinutes);
    bucket.taskIds.push(task.id);
    buckets.set(key, bucket);
  }
  const slices = [];
  for (const [key, bucket] of buckets) {
    if (bucket.minutes <= 0) continue;
    slices.push({ key, label: bucket.label, minutes: bucket.minutes, taskIds: [...bucket.taskIds] });
  }
  return {
    slices,
    unallocatedMinutes: allocatable - scheduled,
    allocatableMinutes: allocatable,
    scheduledMinutes: scheduled,
    overcrowded: scheduled > allocatable,
    insufficientAllocatable: allocatable <= 0
  };
}

/* 最大扇区补差，保证四舍五入后合计恒为 100 */
export function normalizePercent(slices) {
  if (!slices || slices.length === 0) return [];
  const total = slices.reduce((s, x) => s + Math.max(0, x.minutes), 0);
  if (total <= 0) return [];
  const rounded = slices.map((x) => Math.round((Math.max(0, x.minutes) / total) * 100));
  const diff = 100 - rounded.reduce((s, v) => s + v, 0);
  let maxIndex = 0;
  for (let i = 1; i < slices.length; i += 1) if (slices[i].minutes > slices[maxIndex].minutes) maxIndex = i;
  rounded[maxIndex] += diff;
  return slices.map((x, i) => ({ key: x.key, label: x.label, minutes: x.minutes, taskIds: [...(x.taskIds || [])], percent: rounded[i] }));
}

export function buildPieSlices(result) {
  const slices = result.slices.map((s) => ({ ...s, taskIds: [...s.taskIds] }));
  if (!result.overcrowded && result.unallocatedMinutes > 0) {
    slices.push({ key: UNALLOCATED_KEY, label: UNALLOCATED_LABEL, minutes: result.unallocatedMinutes, taskIds: [] });
  }
  return slices;
}

export const isUnallocatedKey = (key) => key === UNALLOCATED_KEY;

/* ---------- 复盘统计 ---------- */
const inRange = (day, start, end) => day !== '' && day >= start && day <= end;

export const sessionsInRange = (sessions, start, end) =>
  (sessions || []).filter((s) => inRange(resolveSessionDay(s.startedAt), start, end));

export const tasksInRange = (tasks, start, end) =>
  (tasks || []).filter((t) => t.dueDate >= start && t.dueDate <= end);

export function buildRangeContext(rangeType, anchorDate) {
  const range = rangeType === 'day' ? dayRange(anchorDate) : rangeType === 'week' ? weekRange(anchorDate) : monthRange(anchorDate);
  return { rangeType, start: range.start, end: range.end, dayCount: rangeDayCount(range), previous: previousRange(range, rangeType) };
}

export const makeRatio = (numerator, denominator) =>
  ({ numerator, denominator, ratio: denominator > 0 ? numerator / denominator : null });

export const dailyAverageMinutes = (effectiveSeconds, dayCount) =>
  (Number.isFinite(effectiveSeconds) && Number.isFinite(dayCount) && dayCount > 0) ? effectiveSeconds / 60 / dayCount : 0;

export function rangeMetrics(ctx, data) {
  const sessions = sessionsInRange(data.focusSessions, ctx.start, ctx.end);
  const effective = effectiveFocusSeconds(sessions);
  const tasks = tasksInRange(data.tasks, ctx.start, ctx.end);
  return {
    effectiveSeconds: effective.effectiveSeconds,
    interruptionCount: effective.interruptionCount,
    dailyAvgMinutes: dailyAverageMinutes(effective.effectiveSeconds, ctx.dayCount),
    taskCompletionRate: makeRatio(tasks.filter((t) => t.done).length, tasks.length),
    plannedMinutes: tasks.reduce((s, t) => s + (Number(t.estimatedMinutes) || 0), 0),
    actualMinutes: effective.effectiveSeconds / 60
  };
}

function groupEffectiveSecondsByGoal(goals, sessions) {
  const groups = new Map();
  for (const s of sessions || []) {
    const bucket = groups.get(s.goalId ?? null) || [];
    bucket.push(s);
    groups.set(s.goalId ?? null, bucket);
  }
  const result = [];
  for (const [goalId, group] of groups) {
    const seconds = effectiveFocusSeconds(group).effectiveSeconds;
    if (seconds <= 0) continue;
    const goal = (goals || []).find((g) => g.id === goalId);
    result.push({ goalId, title: goal ? goal.title : '未归属', seconds });
  }
  return result.sort((a, b) => b.seconds - a.seconds);
}

export function streakDays(data, endDayKey, dailyGoalMinutes) {
  if (!Number.isFinite(dailyGoalMinutes) || dailyGoalMinutes <= 0) return null;
  const thresholdSeconds = dailyGoalMinutes * 60;
  const buckets = new Map();
  for (const s of data.focusSessions || []) {
    const day = resolveSessionDay(s.startedAt);
    if (day === '') continue;
    const bucket = buckets.get(day) || [];
    bucket.push(s);
    buckets.set(day, bucket);
  }
  const secondsByDay = new Map();
  for (const [day, sessions] of buckets) secondsByDay.set(day, effectiveFocusSeconds(sessions).effectiveSeconds);
  let streak = 0, cursor = endDayKey;
  for (let step = 0; step < MAX_STREAK_LOOKBACK; step += 1) {
    if ((secondsByDay.get(cursor) || 0) < thresholdSeconds) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function planVsActual(ctx, data) {
  const actualMinutes = effectiveFocusSeconds(sessionsInRange(data.focusSessions, ctx.start, ctx.end)).effectiveSeconds / 60;
  const plannedMinutes = tasksInRange(data.tasks, ctx.start, ctx.end)
    .reduce((s, t) => s + (Number(t.estimatedMinutes) || 0), 0);
  const deltaMinutes = actualMinutes - plannedMinutes;
  return { plannedMinutes, actualMinutes, deltaMinutes, deltaPercent: plannedMinutes > 0 ? (deltaMinutes / plannedMinutes) * 100 : null };
}

export function compareToPrevious(currentSeconds, previousSeconds) {
  const prev = Number.isFinite(previousSeconds) ? previousSeconds : 0;
  const cur = Number.isFinite(currentSeconds) ? currentSeconds : 0;
  const deltaSeconds = cur - prev;
  return { previousSeconds: prev, deltaSeconds, deltaPercent: prev > 0 ? (deltaSeconds / prev) * 100 : null };
}

export function distributionByGoal(sessions, data) {
  const grouped = groupEffectiveSecondsByGoal(data.goals, sessions);
  const named = grouped.filter((x) => x.goalId !== null);
  const unassigned = grouped.find((x) => x.goalId === null);
  const slices = named.slice(0, 6).map((x) => ({ key: x.goalId, label: x.title, minutes: x.seconds / 60, taskIds: [] }));
  const rest = named.slice(6);
  if (rest.length) slices.push({ key: 'other', label: '其他', minutes: rest.reduce((s, x) => s + x.seconds / 60, 0), taskIds: [] });
  if (unassigned) slices.push({ key: 'unassigned', label: '未归属', minutes: unassigned.seconds / 60, taskIds: [] });
  return slices;
}

export function effectiveByDay(data, start, end) {
  const sessions = sessionsInRange(data.focusSessions, start, end);
  const buckets = new Map();
  for (const s of sessions) {
    const day = resolveSessionDay(s.startedAt);
    if (day === '') continue;
    const bucket = buckets.get(day) || [];
    bucket.push(s);
    buckets.set(day, bucket);
  }
  const totalDays = diffDays(start, end);
  if (totalDays < 0 || totalDays > 4000) return [];
  const result = [];
  for (let offset = 0; offset <= totalDays; offset += 1) {
    const day = addDays(start, offset);
    const bucket = buckets.get(day);
    result.push({ day, seconds: bucket ? effectiveFocusSeconds(bucket).effectiveSeconds : 0 });
  }
  return result;
}

export function sessionTargetLabel(session, data) {
  if (session.taskId) {
    const task = (data.tasks || []).find((t) => t.id === session.taskId);
    if (task) return `任务：${task.title}`;
  }
  if (session.goalId) {
    const goal = (data.goals || []).find((g) => g.id === session.goalId);
    if (goal) return `目标：${goal.title}`;
  }
  return '自由专注';
}

/* ---------- CSV ---------- */
const csvField = (value) => /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const safeNumber = (v) => Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '';

export function buildReviewCsv(ctx, metrics, data) {
  const rangeLabel = ctx.rangeType === 'day' ? '按日' : ctx.rangeType === 'week' ? '按周' : '按月';
  const sessions = sessionsInRange(data.focusSessions, ctx.start, ctx.end);
  const planActual = planVsActual(ctx, data);
  const distribution = distributionByGoal(sessions, data)
    .map((s) => `${s.label} ${(s.minutes / 60).toFixed(1)} 小时`).join('；');
  const header = ['范围标识', '日期', '有效专注分钟', '计划预估时长', '实际有效时长', '偏差小时', '偏差百分比', '任务完成数', '任务完成率', '中断次数', '目标分布'];
  const row = [
    rangeLabel,
    `${ctx.start} 至 ${ctx.end}`,
    safeNumber(metrics.effectiveSeconds / 60),
    safeNumber(metrics.plannedMinutes),
    safeNumber(metrics.actualMinutes),
    safeNumber(planActual.deltaMinutes / 60),
    planActual.deltaPercent === null ? '' : safeNumber(planActual.deltaPercent),
    String(metrics.taskCompletionRate.numerator),
    metrics.taskCompletionRate.ratio === null ? '暂无任务' : `${Math.round(metrics.taskCompletionRate.ratio * 100)}%`,
    String(metrics.interruptionCount),
    distribution === '' ? '无' : distribution
  ];
  return `\uFEFF${header.map(csvField).join(',')}\n${row.map(csvField).join(',')}\n`;
}

export function formatRangeLabel(ctx) {
  if (ctx.rangeType === 'day') return `${ctx.start} 按日`;
  return `${ctx.start} 至 ${ctx.end} ${ctx.rangeType === 'week' ? '按周' : '按月'}`;
}