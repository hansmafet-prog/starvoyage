/* ===== 星航 · 专注会话快照引擎（零依赖纯函数） =====
 * 移植自队友 Maltose- study-planner 的 src/lib/focusStats.ts。
 * 核心纪律：记时间戳而非计秒 → 刷新/合盖可恢复；检测时钟回拨与剩余异常增大；
 * 放弃/中断不计有效专注；有效专注单轮下限 5 分钟、上限 12 小时。 */

export const MAX_ACTUAL_SECONDS = 43200;
export const MIN_EFFECTIVE_SECONDS = 300;
const ANOMALY_INCREASE_SECONDS = 60;

const startedAtMs = (s) => new Date(s.startedAt).getTime();

function isSnapshotTimingValid(s) {
  return Number.isFinite(startedAtMs(s))
    && Number.isFinite(s.endsAtMs)
    && Number.isFinite(s.pausedTotalMs)
    && Number.isFinite(s.plannedMinutes)
    && s.plannedMinutes > 0;
}

export function remainingSeconds(s, nowMs) {
  const referenceMs = s.pausedAtMs ?? nowMs;
  return Math.max(0, Math.floor((s.endsAtMs - referenceMs) / 1000));
}

export function actualFocusSeconds(s, nowMs) {
  const referenceMs = s.pausedAtMs ?? nowMs;
  const elapsedMs = referenceMs - startedAtMs(s) - s.pausedTotalMs;
  return Math.min(MAX_ACTUAL_SECONDS, Math.max(0, Math.floor(elapsedMs / 1000)));
}

export function resolveOutcome({ snapshot, nowMs, endedBy }) {
  if (endedBy === 'abandon') return '放弃';
  if (endedBy === 'anomaly') return '中断';
  const plannedSeconds = snapshot.plannedMinutes * 60;
  return actualFocusSeconds(snapshot, nowMs) >= plannedSeconds ? '完成' : '中断';
}

/* 刷新/切回页面时的恢复决策：继续 / 离开期间已完成 / 异常中断 */
export function restoreDecision(s, nowMs) {
  if (!isSnapshotTimingValid(s)) return { kind: 'interrupt', reason: '专注记录结构损坏' };
  if (nowMs < startedAtMs(s)) return { kind: 'interrupt', reason: '检测到系统时间回拨' };
  if (s.pausedAtMs !== null) return { kind: 'continue' };
  const remaining = remainingSeconds(s, nowMs);
  if (remaining <= 0) return { kind: 'finalizeComplete' };
  if (s.lastObservedRemainingSec !== null && remaining > s.lastObservedRemainingSec + ANOMALY_INCREASE_SECONDS) {
    return { kind: 'interrupt', reason: '剩余时间异常增大' };
  }
  return { kind: 'continue' };
}

export function buildFinalSession(s, nowMs, outcome) {
  const startMs = startedAtMs(s);
  const safeNowMs = Number.isFinite(startMs) ? Math.max(nowMs, startMs) : nowMs;
  const plannedSeconds = Math.max(0, Math.trunc(s.plannedMinutes * 60));
  const measured = actualFocusSeconds(s, safeNowMs);
  const actualSeconds = outcome === '完成' ? Math.min(MAX_ACTUAL_SECONDS, plannedSeconds) : measured;
  return {
    id: s.id,
    taskId: s.taskId ?? null,
    goalId: s.goalId ?? null,
    startedAt: s.startedAt,
    endedAt: new Date(safeNowMs).toISOString(),
    plannedMinutes: s.plannedMinutes,
    actualSeconds,
    outcome
  };
}

/* 有效专注：仅「完成」且 ≥5 分钟计入；放弃/中断只计中断次数 */
export function effectiveFocusSeconds(sessions) {
  let effectiveSeconds = 0, interruptionCount = 0;
  for (const session of sessions || []) {
    if (!session
      || (session.outcome !== '完成' && session.outcome !== '放弃' && session.outcome !== '中断')
      || !Number.isInteger(session.actualSeconds)
      || session.actualSeconds < 0
      || session.actualSeconds > MAX_ACTUAL_SECONDS) continue;
    if (session.outcome === '完成') {
      if (session.actualSeconds >= MIN_EFFECTIVE_SECONDS) effectiveSeconds += session.actualSeconds;
      continue;
    }
    interruptionCount += 1;
  }
  return { effectiveSeconds, interruptionCount };
}

export function pauseSnapshot(s, nowMs) {
  if (s.pausedAtMs !== null) return s;
  return { ...s, pausedAtMs: nowMs, lastObservedRemainingSec: remainingSeconds(s, nowMs) };
}

export function resumeSnapshot(s, nowMs) {
  if (s.pausedAtMs === null) return s;
  const pausedDeltaMs = Math.max(0, nowMs - s.pausedAtMs);
  const resumed = { ...s, pausedTotalMs: s.pausedTotalMs + pausedDeltaMs, endsAtMs: s.endsAtMs + pausedDeltaMs, pausedAtMs: null };
  return { ...resumed, lastObservedRemainingSec: remainingSeconds(resumed, nowMs) };
}

export function tickSnapshot(s, nowMs) {
  return { ...s, lastObservedRemainingSec: remainingSeconds(s, nowMs) };
}

export function remainingBreakSeconds(breakUntilMs, nowMs) {
  if (!Number.isFinite(breakUntilMs) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.ceil((breakUntilMs - nowMs) / 1000));
}

export const isValidPlannedMinutes = (v) => Number.isInteger(v) && v >= 1 && v <= 180;

export function createSnapshot({ id, taskId, goalId, plannedMinutes, nowMs }) {
  const minutes = Math.min(180, Math.max(1, Math.trunc(plannedMinutes)));
  return {
    id,
    taskId: taskId ?? null,
    goalId: goalId ?? null,
    plannedMinutes: minutes,
    startedAt: new Date(nowMs).toISOString(),
    endsAtMs: nowMs + minutes * 60000,
    pausedTotalMs: 0,
    pausedAtMs: null,
    lastObservedRemainingSec: minutes * 60
  };
}