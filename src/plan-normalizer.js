import { generatePlan } from './planner.js';

function text(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function stringList(value) {
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === 'string') return item.trim();
    if (item && typeof item === 'object') return text(item.text || item.task || item.content || item.title);
    return '';
  }).filter(Boolean);
}

function normalizeAnalysis(value, fallback) {
  if (typeof value === 'string' && value.trim()) return [{ title: '现状与目标分析', label: 'AI 分析', content: value.trim() }];
  if (value && !Array.isArray(value) && typeof value === 'object') {
    const content = text(value.content || value.summary || value.current_situation || value.description);
    if (content) return [{ title: text(value.title, '现状与目标分析'), label: 'AI 分析', content }];
  }
  if (Array.isArray(value)) {
    const items = value.map((item, index) => {
      if (typeof item === 'string') return { title: `现状分析 ${index + 1}`, label: 'AI 分析', content: item.trim() };
      if (!item || typeof item !== 'object') return null;
      const content = text(item.content || item.summary || item.description);
      return content ? { title: text(item.title, `现状分析 ${index + 1}`), label: text(item.label, 'AI 分析'), content } : null;
    }).filter((item) => item?.content);
    if (items.length) return items;
  }
  return fallback;
}

function normalizePriorities(value, fallback) {
  if (!Array.isArray(value) || !value.length) return fallback;
  const items = value.map((item, index) => {
    const base = fallback[index % fallback.length];
    if (typeof item === 'string' && item.trim()) return { ...base, name: item.trim() };
    if (!item || typeof item !== 'object') return null;
    const name = text(item.name || item.course || item.title, base.name);
    const hours = Number(item.weeklyHours ?? item.weekly_hours ?? item.hours ?? base.weeklyHours);
    return {
      ...base,
      name,
      level: text(item.level || item.priority, base.level),
      weeklyHours: Number.isFinite(hours) && hours > 0 ? hours : base.weeklyHours,
      reason: text(item.reason || item.analysis, base.reason),
      action: text(item.action || item.task || item.suggestion, base.action)
    };
  }).filter(Boolean);
  return items.length ? items : fallback;
}

function normalizePhases(value, fallback) {
  if (!Array.isArray(value) || !value.length) return fallback;
  const phases = value.map((item, index) => {
    const base = fallback[index] || fallback[fallback.length - 1];
    if (!item || typeof item !== 'object') return null;
    const tasks = stringList(item.tasks);
    const weeks = text(item.weeks || item.period, base.period);
    const focus = text(item.focus || item.title, base.focus);
    return {
      ...base,
      weeks,
      period: weeks,
      title: text(item.title, focus || base.title),
      focus,
      tasks: tasks.length ? tasks : base.tasks,
      outcome: text(item.outcome || item.deliverable, base.outcome)
    };
  }).filter(Boolean);
  return phases.length ? phases : fallback;
}

export function normalizeDifyPlan(rawPlan, profile) {
  if (!rawPlan || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) throw new Error('Dify 规划不是有效对象');
  const basePlan = generatePlan(profile);
  return {
    ...basePlan,
    analysis: normalizeAnalysis(rawPlan.analysis, basePlan.analysis),
    priorities: normalizePriorities(rawPlan.priorities, basePlan.priorities),
    phases: normalizePhases(rawPlan.phases, basePlan.phases),
    weekly_template: rawPlan.weekly_template ?? rawPlan.weeklyTemplate ?? null,
    risks: stringList(rawPlan.risks),
    nextSteps: stringList(rawPlan.nextSteps).length === 4 ? stringList(rawPlan.nextSteps) : basePlan.nextSteps
  };
}