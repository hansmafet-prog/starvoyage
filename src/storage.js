const STORAGE_KEY = 'zhiya.planner.v2';
const DRAFT_KEY = 'zhiya.planner.draft.v2';
const MAX_PLANS = 30;

function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function emptyState() {
  return { activePlanId: null, plans: [] };
}

function normalizeRecord(record) {
  if (!record || typeof record.id !== 'string' || !record.plan?.profile || !Array.isArray(record.plan.phases)) return null;
  return {
    id: record.id,
    title: String(record.title || `${record.plan.profile.major} · ${record.plan.goalLabel || record.plan.profile.goal}`),
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || record.createdAt || new Date().toISOString(),
    plan: record.plan,
    meta: record.meta || { engine: 'rule', requestedEngine: 'rule', fallback: false, message: '当前为本地规则生成' },
    completedTasks: record.completedTasks && typeof record.completedTasks === 'object' ? record.completedTasks : {},
    review: typeof record.review === 'string' ? record.review : ''
  };
}

export function readPlannerState(storage = defaultStorage()) {
  if (!storage) return emptyState();
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.plans)) return emptyState();
    const plans = parsed.plans.map(normalizeRecord).filter(Boolean).slice(0, MAX_PLANS);
    const activePlanId = parsed.activePlanId === null
      ? null
      : plans.some((plan) => plan.id === parsed.activePlanId) ? parsed.activePlanId : plans[0]?.id || null;
    return { activePlanId, plans };
  } catch {
    return emptyState();
  }
}

function writePlannerState(state, storage) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function createStoredPlan(plan, meta, storage = defaultStorage()) {
  const state = readPlannerState(storage);
  const now = new Date().toISOString();
  const record = {
    id: globalThis.crypto?.randomUUID?.() || `plan-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: `${plan.profile.major} · ${plan.goalLabel}方向`,
    createdAt: now,
    updatedAt: now,
    plan,
    meta,
    completedTasks: {},
    review: ''
  };
  state.plans.unshift(record);
  state.plans = state.plans.slice(0, MAX_PLANS);
  state.activePlanId = record.id;
  return { record, persisted: writePlannerState(state, storage) };
}

export function updateStoredPlan(id, updates, storage = defaultStorage()) {
  const state = readPlannerState(storage);
  const index = state.plans.findIndex((plan) => plan.id === id);
  if (index < 0) return { record: null, persisted: false };
  const record = normalizeRecord({ ...state.plans[index], ...updates, id, updatedAt: new Date().toISOString() });
  state.plans[index] = record;
  state.activePlanId = id;
  return { record, persisted: writePlannerState(state, storage) };
}

export function deleteStoredPlan(id, storage = defaultStorage()) {
  const state = readPlannerState(storage);
  state.plans = state.plans.filter((plan) => plan.id !== id);
  if (state.activePlanId === id) state.activePlanId = state.plans[0]?.id || null;
  return { state, persisted: writePlannerState(state, storage) };
}

export function setActiveStoredPlan(id, storage = defaultStorage()) {
  const state = readPlannerState(storage);
  state.activePlanId = state.plans.some((plan) => plan.id === id) ? id : null;
  writePlannerState(state, storage);
  return state.plans.find((plan) => plan.id === state.activePlanId) || null;
}

export function getActiveStoredPlan(storage = defaultStorage()) {
  const state = readPlannerState(storage);
  return state.plans.find((plan) => plan.id === state.activePlanId) || null;
}

export function readProfileDraft(storage = defaultStorage()) {
  if (!storage) return null;
  try {
    const draft = JSON.parse(storage.getItem(DRAFT_KEY) || 'null');
    if (!draft?.profile || typeof draft.profile !== 'object') return null;
    return { profile: draft.profile, engine: draft.engine === 'model' ? 'model' : 'rule' };
  } catch {
    return null;
  }
}

export function saveProfileDraft(profile, engine = 'rule', storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify({
      profile,
      engine: engine === 'model' ? 'model' : 'rule',
      updatedAt: new Date().toISOString()
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearProfileDraft(storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}

export function getTaskId(phaseIndex, taskIndex) {
  return `phase-${phaseIndex}-task-${taskIndex}`;
}

export function calculateTaskProgress(plan, completedTasks = {}) {
  const total = plan.phases.reduce((sum, phase) => sum + phase.tasks.length, 0);
  let completed = 0;
  plan.phases.forEach((phase, phaseIndex) => {
    phase.tasks.forEach((task, taskIndex) => {
      if (completedTasks[getTaskId(phaseIndex, taskIndex)] === true) completed += 1;
    });
  });
  return { completed, total, percent: total ? Math.round(completed / total * 100) : 0 };
}