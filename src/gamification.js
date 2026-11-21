const GAME_KEY = 'zhiya.gamification.v1';

function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function emptyGame() {
  return { xp: 0, rewardedTasks: {}, activityDates: [] };
}

function readGame(storage) {
  if (!storage) return emptyGame();
  try {
    const parsed = JSON.parse(storage.getItem(GAME_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return emptyGame();
    return {
      xp: Number.isFinite(parsed.xp) && parsed.xp >= 0 ? Math.floor(parsed.xp) : 0,
      rewardedTasks: parsed.rewardedTasks && typeof parsed.rewardedTasks === 'object' ? parsed.rewardedTasks : {},
      activityDates: Array.isArray(parsed.activityDates) ? parsed.activityDates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).slice(-400) : []
    };
  } catch {
    return emptyGame();
  }
}

function writeGame(state, storage) {
  if (!storage) return false;
  try {
    storage.setItem(GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLevelProgress(xp) {
  const normalized = Number.isFinite(xp) && xp >= 0 ? Math.floor(xp) : 0;
  const currentLevelXp = normalized % 100;
  return {
    xp: normalized,
    level: Math.floor(normalized / 100) + 1,
    currentLevelXp,
    remainingXp: 100 - currentLevelXp,
    percent: currentLevelXp
  };
}

export function calculateStreak(dates, now = new Date()) {
  const unique = new Set(dates);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!unique.has(getLocalDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  if (!unique.has(getLocalDateKey(cursor))) return 0;
  let streak = 0;
  while (unique.has(getLocalDateKey(cursor)) && streak <= 400) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getGamificationState(storage = defaultStorage()) {
  const game = readGame(storage);
  return { ...game, ...getLevelProgress(game.xp), streak: calculateStreak(game.activityDates) };
}

export function recordTaskCompletion(planId, taskId, storage = defaultStorage(), now = new Date()) {
  const game = readGame(storage);
  const rewardKey = `${planId}:${taskId}`;
  let awarded = false;
  if (!game.rewardedTasks[rewardKey]) {
    game.rewardedTasks[rewardKey] = true;
    game.xp += 10;
    awarded = true;
  }
  const today = getLocalDateKey(now);
  if (!game.activityDates.includes(today)) game.activityDates = [...game.activityDates, today].slice(-400);
  const persisted = writeGame(game, storage);
  return { ...game, ...getLevelProgress(game.xp), streak: calculateStreak(game.activityDates, now), awarded, persisted };
}