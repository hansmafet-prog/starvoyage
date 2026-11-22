/* ===== 星航 · 本地日期环工具（零依赖纯函数） =====
 * 移植自队友 Maltose- study-planner 的 src/lib/date.ts（152 单测验证过的逻辑），
 * 改写为原生 ESM。周一起始周、本地时区日键、跨月/跨年安全。 */

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

const pad2 = (v) => String(v).padStart(2, '0');

export function toLocalDateKey(input) {
  const date = typeof input === 'number' ? new Date(input) : input;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseIsoDate(value) {
  const m = ISO_DATE_PATTERN.exec(String(value ?? ''));
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export const isValidIsoDate = (v) => parseIsoDate(v) !== null;

export function addDays(dateKey, days) {
  const date = parseIsoDate(dateKey);
  if (!date || !Number.isFinite(days)) return dateKey;
  return toLocalDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + Math.trunc(days)));
}

export function mondayOf(dateKey) {
  const date = parseIsoDate(dateKey);
  if (!date) return dateKey;
  return addDays(dateKey, -((date.getDay() + 6) % 7));
}

function toDayNumber(dateKey) {
  const date = parseIsoDate(dateKey);
  if (!date) return null;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

export function diffDays(fromKey, toKey) {
  const from = toDayNumber(fromKey), to = toDayNumber(toKey);
  if (from === null || to === null) return 0;
  return Math.round(to - from);
}

export function planWeekDays(weekStart) {
  if (!isValidIsoDate(weekStart)) return Array.from({ length: 7 }, () => '');
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export const dayRange = (anchor) => ({ start: anchor, end: anchor });

export function weekRange(anchor) {
  const start = mondayOf(anchor);
  return { start, end: addDays(start, 6) };
}

export function monthRange(anchor) {
  const date = parseIsoDate(anchor);
  if (!date) return { start: anchor, end: anchor };
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return {
    start: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-01`,
    end: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(lastDay)}`
  };
}

export function addMonths(dateKey, months) {
  const date = parseIsoDate(dateKey);
  if (!date || !Number.isFinite(months)) return dateKey;
  const target = new Date(date.getFullYear(), date.getMonth() + Math.trunc(months), 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toLocalDateKey(new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDay)));
}

export function previousRange(range, type) {
  if (type === 'day') {
    const p = addDays(range.start, -1);
    return { start: p, end: p };
  }
  if (type === 'week') return { start: addDays(range.start, -7), end: addDays(range.start, -1) };
  return monthRange(addDays(range.start, -1));
}

export const rangeDayCount = (range) => diffDays(range.start, range.end) + 1;

export function resolveSessionDay(startedAt) {
  const date = new Date(startedAt);
  if (Number.isNaN(date.getTime())) return '';
  return toLocalDateKey(date);
}