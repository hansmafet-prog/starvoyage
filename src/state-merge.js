export function hasMeaningfulState(state) {
  if (!state || typeof state !== 'object') return false;
  return Boolean(
    state.plans?.length ||
    state.reviews?.length ||
    state.schedules?.length ||
    Object.values(state.done || {}).some((items) => Array.isArray(items) && items.length > 0) ||
    state.focus?.sessions?.length ||
    (state.xp || 0) > 0 ||
    (state.streak || 0) > 0 ||
    (state.pomo?.n || 0) > 0
  );
}

function mergeArrayById(primary = [], secondary = [], limit = 20) {
  const out = [];
  const seen = new Set();
  for (const item of [...primary, ...secondary]) {
    if (!item || typeof item !== 'object') continue;
    const key = item.id || JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function mergeUserStates(localState = {}, remoteState = {}) {
  const local = localState && typeof localState === 'object' ? localState : {};
  const remote = remoteState && typeof remoteState === 'object' ? remoteState : {};

  const plans = mergeArrayById(local.plans, remote.plans, 12);
  const schedules = mergeArrayById(local.schedules, remote.schedules, 6);

  const done = {};
  for (const planId of new Set([...Object.keys(remote.done || {}), ...Object.keys(local.done || {})])) {
    const merged = new Set([
      ...(Array.isArray(remote.done?.[planId]) ? remote.done[planId] : []),
      ...(Array.isArray(local.done?.[planId]) ? local.done[planId] : [])
    ]);
    if (merged.size) done[planId] = [...merged];
  }

  const taskMeta = { ...(remote.taskMeta || {}) };
  for (const [planId, metaMap] of Object.entries(local.taskMeta || {})) {
    taskMeta[planId] = { ...(taskMeta[planId] || {}), ...(metaMap || {}) };
  }

  const reviewSeen = new Set();
  const reviews = [];
  for (const item of [...(remote.reviews || []), ...(local.reviews || [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = `${item.date || ''}|${item.text || ''}`;
    if (reviewSeen.has(key)) continue;
    reviewSeen.add(key);
    reviews.push(item);
  }

  const localChats = Array.isArray(local.chats) ? local.chats : [];
  const remoteChats = Array.isArray(remote.chats) ? remote.chats : [];
  const chats = (remoteChats.length >= localChats.length ? remoteChats : localChats).slice(-80);

  const sessions = mergeArrayById(remote.focus?.sessions, local.focus?.sessions, 400);
  const active = local.focus?.active || remote.focus?.active || null;
  const breakUntilMs = Math.max(Number(local.focus?.breakUntilMs) || 0, Number(remote.focus?.breakUntilMs) || 0);

  const localDate = String(local.lastCheck || '');
  const remoteDate = String(remote.lastCheck || '');
  const lastCheck = localDate >= remoteDate ? localDate : remoteDate;

  const pomoDate = String(local.pomo?.date || '') >= String(remote.pomo?.date || '') ? (local.pomo?.date || '') : (remote.pomo?.date || '');
  const pomoCount = local.pomo?.date === remote.pomo?.date
    ? Math.max(Number(local.pomo?.n) || 0, Number(remote.pomo?.n) || 0)
    : (String(local.pomo?.date || '') >= String(remote.pomo?.date || '') ? (Number(local.pomo?.n) || 0) : (Number(remote.pomo?.n) || 0));

  return {
    ...remote,
    ...local,
    plans,
    done,
    taskMeta,
    reviews: reviews.slice(-30),
    chats,
    schedules,
    xp: Math.max(Number(local.xp) || 0, Number(remote.xp) || 0),
    streak: Math.max(Number(local.streak) || 0, Number(remote.streak) || 0),
    lastCheck,
    pomo: { date: pomoDate, n: pomoCount },
    settings: { ...(remote.settings || {}), ...(local.settings || {}) },
    focus: { active, sessions, breakUntilMs }
  };
}
