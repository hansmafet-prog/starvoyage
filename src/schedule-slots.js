export const WEEKDAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const WEEKDAY_LABELS = {
  monday: '周一',
  tuesday: '周二',
  wednesday: '周三',
  thursday: '周四',
  friday: '周五',
  saturday: '周六',
  sunday: '周日'
};

const DAY_ALIAS_TO_KEY = {
  星期一: 'monday', 周一: 'monday', 礼拜一: 'monday',
  星期二: 'tuesday', 周二: 'tuesday', 礼拜二: 'tuesday',
  星期三: 'wednesday', 周三: 'wednesday', 礼拜三: 'wednesday',
  星期四: 'thursday', 周四: 'thursday', 礼拜四: 'thursday',
  星期五: 'friday', 周五: 'friday', 礼拜五: 'friday',
  星期六: 'saturday', 周六: 'saturday', 礼拜六: 'saturday',
  星期日: 'sunday', 星期天: 'sunday', 周日: 'sunday', 周天: 'sunday', 礼拜日: 'sunday', 礼拜天: 'sunday'
};

export function normalizeWeekdayKey(rawDay) {
  const text = String(rawDay || '').trim();
  if (!text) return '';
  for (const [alias, key] of Object.entries(DAY_ALIAS_TO_KEY)) {
    if (text.includes(alias)) return key;
  }
  return '';
}

export function analyzeScheduleSlots(scheduleOrEntries) {
  const entries = Array.isArray(scheduleOrEntries)
    ? scheduleOrEntries
    : Array.isArray(scheduleOrEntries?.entries)
      ? scheduleOrEntries.entries
      : [];

  const byDay = Object.fromEntries(WEEKDAY_KEYS.map((key) => [key, []]));
  const seen = new Set();

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const key = normalizeWeekdayKey(entry.day);
    if (!key) continue;
    const name = String(entry.name || '').trim();
    if (!name) continue;
    const time = String(entry.time || (entry.period ? `第${entry.period}节` : '')).trim();
    const dedup = `${key}|${name}|${time}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    byDay[key].push({
      name,
      time: time || '节次待定',
      weeks: String(entry.weeks || '').trim(),
      location: String(entry.location || '').trim()
    });
  }

  const busyDays = [];
  const lightDays = [];
  const freeDays = [];

  for (const key of WEEKDAY_KEYS) {
    const count = byDay[key].length;
    if (count >= 2) busyDays.push(key);
    else if (count === 1) lightDays.push(key);
    else freeDays.push(key);
  }

  const weekdayFree = freeDays.filter((key) => key !== 'saturday' && key !== 'sunday');
  const dayDescriptions = WEEKDAY_KEYS.map((key) => {
    const label = WEEKDAY_LABELS[key];
    const items = byDay[key];
    if (!items.length) return `${label}无排课`;
    return `${label}${items.length}节（${items.map((item) => `${item.name}${item.time && item.time !== '节次待定' ? ` ${item.time}` : ''}`).slice(0, 3).join('、')}）`;
  });

  const hasEntries = entries.some((entry) => normalizeWeekdayKey(entry?.day));
  const summaryText = hasEntries
    ? `课表周分布：${dayDescriptions.filter((_, index) => index < 5 || byDay[WEEKDAY_KEYS[index]].length > 0).join('；')}。空余较多日：${(weekdayFree.length ? weekdayFree : lightDays).map((key) => WEEKDAY_LABELS[key]).join('、') || '周末'}。`
    : '';

  return {
    hasEntries,
    byDay,
    busyDays,
    lightDays,
    freeDays,
    weekdayFree,
    summaryText
  };
}
