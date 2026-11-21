import { requestPlan } from './api.js';
import { extractCourses } from './course-parser.js';
import { getGamificationState, recordTaskCompletion } from './gamification.js';
import { sampleProfile } from './sample-data.js';
import {
  calculateTaskProgress,
  clearProfileDraft,
  createStoredPlan,
  deleteStoredPlan,
  getActiveStoredPlan,
  getTaskId,
  readPlannerState,
  readProfileDraft,
  saveProfileDraft,
  setActiveStoredPlan,
  updateStoredPlan
} from './storage.js';

const form = document.querySelector('#planner-form');
const hoursInput = document.querySelector('#weekly-hours');
const hoursOutput = document.querySelector('#hours-output');
const formError = document.querySelector('#form-error');
const generateButton = document.querySelector('#generate-plan');
const reviewInput = document.querySelector('#weekly-review');
const views = [...document.querySelectorAll('[data-view]')];
let currentRecord = null;
let currentFormStep = 1;
let reviewSaveTimer;
let toastTimer;
let isGenerating = false;

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createIcon(name) {
  const icon = createElement('span', 'icon-mask');
  icon.style.setProperty('--icon', `url("/vendor/tabler/icons/${name}.svg")`);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
}

function renderGamification() {
  const game = getGamificationState();
  document.querySelector('#streak-count').textContent = `连续 ${game.streak} 天`;
  document.querySelector('#level-label').textContent = `Lv.${game.level}`;
  document.querySelector('#total-xp').textContent = `${game.xp} XP`;
  document.querySelector('#xp-label').textContent = `${game.currentLevelXp}/100 XP`;
  document.querySelector('#xp-progress').style.width = `${game.percent}%`;
  document.querySelector('#xp-progress').parentElement.setAttribute('aria-valuenow', String(game.currentLevelXp));
}

function showView(viewName, updateHistory = true) {
  const validView = views.some((view) => view.dataset.view === viewName) ? viewName : 'home';
  if (validView === 'result' && !currentRecord) {
    showView('form', updateHistory);
    return;
  }
  views.forEach((view) => { view.hidden = view.dataset.view !== validView; });
  if (validView === 'library') renderLibrary();
  if (validView === 'home') renderGamification();
  if (updateHistory && window.location.hash !== `#${validView}`) window.history.pushState({ view: validView }, '', `#${validView}`);
  const titles = { home: '知涯 · 学业规划助手', form: '填写学习现状 · 知涯', result: '我的 12 周规划 · 知涯', library: '我的规划 · 知涯' };
  document.title = titles[validView];
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function showFormStep(step) {
  currentFormStep = Math.max(1, Math.min(3, step));
  document.querySelectorAll('[data-form-step]').forEach((panel) => { panel.hidden = Number(panel.dataset.formStep) !== currentFormStep; });
  document.querySelectorAll('[data-form-step-indicator]').forEach((indicator) => {
    const index = Number(indicator.dataset.formStepIndicator);
    indicator.classList.toggle('active', index === currentFormStep);
    indicator.classList.toggle('completed', index < currentFormStep);
  });
  document.querySelector('#form-prev').hidden = currentFormStep === 1;
  document.querySelector('#form-next').hidden = currentFormStep === 3;
  generateButton.hidden = currentFormStep !== 3;
  formError.hidden = true;
}

function validateCurrentStep() {
  const panel = document.querySelector(`[data-form-step="${currentFormStep}"]`);
  const fields = [...panel.querySelectorAll('input, select, textarea')].filter((field) => field.required);
  const invalid = fields.find((field) => !field.checkValidity());
  if (invalid) {
    invalid.reportValidity();
    formError.textContent = currentFormStep === 2 ? '请选择一个目标方向后继续。' : '请补全本步骤的必填信息后继续。';
    formError.hidden = false;
    return false;
  }
  formError.hidden = true;
  return true;
}

function fillForm(profile) {
  form.elements.major.value = profile.major || '';
  form.elements.grade.value = profile.grade || '';
  form.elements.courses.value = profile.courses || '';
  form.elements.performance.value = profile.performance || '';
  form.elements.goal.value = profile.goal || '就业';
  form.elements.weeklyHours.value = profile.weeklyHours || 12;
  form.elements.notes.value = profile.notes || '';
  updateHoursOutput();
  formError.hidden = true;
}

function updateHoursOutput() {
  hoursOutput.value = `${hoursInput.value || 0} 小时 / 周`;
  hoursOutput.textContent = `${hoursInput.value || 0} 小时 / 周`;
}

function getProfile() {
  const data = new FormData(form);
  return {
    major: data.get('major').trim(),
    grade: data.get('grade'),
    courses: data.get('courses').trim(),
    performance: data.get('performance').trim(),
    goal: data.get('goal'),
    weeklyHours: Number(data.get('weeklyHours')),
    notes: data.get('notes').trim()
  };
}

function saveDraft() {
  saveProfileDraft(getProfile(), 'model');
}

function setGenerating(generating) {
  isGenerating = generating;
  generateButton.disabled = generating;
  document.querySelector('#home-sample').disabled = generating;
  generateButton.replaceChildren(createIcon('sparkles'), document.createTextNode(generating ? '正在连接智能体…' : '生成我的规划'));
}

function renderAnalysis(plan) {
  const cards = plan.analysis.map((item, index) => {
    const column = createElement('div', 'col-md-6 col-xl-4');
    const card = createElement('article', 'card h-100');
    const body = createElement('div', 'card-body');
    body.append(createElement('span', 'badge bg-primary-lt mb-2', item.label || `分析 ${index + 1}`), createElement('h3', 'card-title', item.title), createElement('p', 'text-secondary analysis-card-content mb-0', item.content));
    card.append(body);
    column.append(card);
    return column;
  });
  document.querySelector('#analysis-list').replaceChildren(...cards);
}

function renderPriorities(plan) {
  const maxHours = Math.max(...plan.priorities.map((item) => item.weeklyHours));
  const rows = plan.priorities.map((item, index) => {
    const row = createElement('article', 'list-group-item priority-row');
    const body = createElement('div');
    const heading = createElement('div', 'd-flex flex-wrap align-items-center gap-2 mb-1');
    heading.append(createElement('h3', 'h5 mb-0', item.name), createElement('span', 'badge bg-green-lt', item.level));
    body.append(heading, createElement('p', 'text-secondary small mb-1', item.reason), createElement('p', 'small mb-0', `本周行动：${item.action}`));
    const time = createElement('div', 'priority-hours');
    time.append(createElement('strong', '', `${item.weeklyHours} 小时`), createElement('small', 'text-secondary', '每周建议'));
    const progress = createElement('div', 'progress mt-1');
    const fill = createElement('div', 'progress-bar');
    fill.style.width = `${Math.max(10, item.weeklyHours / maxHours * 100)}%`;
    progress.append(fill);
    time.append(progress);
    row.append(createElement('span', 'priority-number', `0${index + 1}`), body, time);
    return row;
  });
  document.querySelector('#priority-list').replaceChildren(...rows);
}

function handleTaskChange(event) {
  if (!currentRecord) return;
  const checkbox = event.currentTarget;
  const completedTasks = { ...currentRecord.completedTasks, [checkbox.dataset.taskId]: checkbox.checked };
  const result = updateStoredPlan(currentRecord.id, { completedTasks });
  currentRecord = result.record || { ...currentRecord, completedTasks };
  if (checkbox.checked) {
    const game = recordTaskCompletion(currentRecord.id, checkbox.dataset.taskId);
    renderGamification();
    if (game.awarded) showToast(`完成打卡，+10 XP · 当前 Lv.${game.level}`);
  }
  updateProgress();
  if (!result.persisted) showToast('浏览器存储不可用，本次勾选仅在当前页面保留');
}

function renderPhases() {
  const { plan, completedTasks } = currentRecord;
  const events = plan.phases.map((phase, phaseIndex) => {
    const event = createElement('article', 'timeline-event');
    const icon = createElement('span', 'timeline-event-icon', String(phaseIndex + 1));
    const card = createElement('div', 'card timeline-event-card');
    const header = createElement('div', 'card-header');
    const heading = createElement('div');
    heading.append(createElement('div', 'page-pretitle', phase.weeks || phase.period), createElement('h3', 'card-title mb-1', phase.title || phase.focus), createElement('small', 'text-secondary', phase.focus));
    const badge = createElement('span', 'badge bg-green-lt ms-auto');
    badge.id = `phase-progress-${phaseIndex}`;
    header.append(heading, badge);
    const body = createElement('div', 'card-body');
    const list = createElement('ul', 'phase-tasks');
    phase.tasks.forEach((task, taskIndex) => {
      const item = document.createElement('li');
      const label = createElement('label', 'task-checkbox-label');
      const checkbox = document.createElement('input');
      const taskId = getTaskId(phaseIndex, taskIndex);
      checkbox.type = 'checkbox';
      checkbox.className = 'task-checkbox';
      checkbox.dataset.taskId = taskId;
      checkbox.checked = completedTasks[taskId] === true;
      checkbox.setAttribute('aria-label', `标记任务：${task}`);
      checkbox.addEventListener('change', handleTaskChange);
      label.append(checkbox, createElement('span', 'task-text', task));
      item.append(label);
      list.append(item);
    });
    body.append(list);
    if (phase.outcome) body.append(createElement('div', 'alert alert-secondary mb-0 mt-2', `阶段成果：${phase.outcome}`));
    card.append(header, body);
    event.append(icon, card);
    return event;
  });
  document.querySelector('#phase-list').replaceChildren(...events);
  updateProgress();
}

function updateProgress() {
  if (!currentRecord) return;
  const progress = calculateTaskProgress(currentRecord.plan, currentRecord.completedTasks);
  document.querySelector('#task-progress-text').textContent = `${progress.completed}/${progress.total}`;
  document.querySelector('#task-progress-bar').style.width = `${progress.percent}%`;
  document.querySelector('#task-progress-bar').parentElement.setAttribute('aria-valuenow', String(progress.percent));
  document.querySelector('#result-task-count').textContent = `${progress.completed}/${progress.total}`;
  currentRecord.plan.phases.forEach((phase, phaseIndex) => {
    const completed = phase.tasks.filter((task, taskIndex) => currentRecord.completedTasks[getTaskId(phaseIndex, taskIndex)] === true).length;
    const element = document.querySelector(`#phase-progress-${phaseIndex}`);
    if (element) element.textContent = `${completed}/${phase.tasks.length}`;
  });
}

function renderRhythm(plan) {
  const items = plan.weeklyRhythm.map((item) => {
    const row = createElement('article', 'rhythm-item');
    const heading = createElement('div', 'rhythm-heading');
    heading.append(createElement('strong', '', item.name), createElement('span', 'text-secondary', `${item.hours} 小时 · ${item.percent}%`));
    const progress = createElement('div', 'progress');
    const fill = createElement('div', 'progress-bar');
    fill.style.width = `${item.percent}%`;
    progress.append(fill);
    row.append(heading, progress, createElement('small', 'text-secondary d-block mt-1', item.description));
    return row;
  });
  document.querySelector('#rhythm-list').replaceChildren(...items);
}

function renderWeeklyTemplate(plan) {
  const section = document.querySelector('#weekly-template-section');
  const container = document.querySelector('#weekly-template-content');
  const template = plan.weekly_template;
  section.hidden = !template;
  document.querySelector('#rhythm-section').hidden = Boolean(template);
  container.replaceChildren();
  if (!template) return;
  if (typeof template === 'string') {
    container.append(createElement('p', 'mb-0 analysis-card-content', template));
    return;
  }
  if (Array.isArray(template)) {
    const list = document.createElement('ol');
    template.forEach((item) => list.append(createElement('li', 'mb-2', typeof item === 'string' ? item : JSON.stringify(item))));
    container.append(list);
    return;
  }
  if (typeof template === 'object') {
    const list = createElement('dl', 'row mb-0');
    Object.entries(template).forEach(([key, value]) => {
      list.append(createElement('dt', 'col-sm-3', key), createElement('dd', 'col-sm-9', typeof value === 'string' ? value : JSON.stringify(value)));
    });
    container.append(list);
  }
}

function renderRisks(plan) {
  const section = document.querySelector('#risks-section');
  section.hidden = !plan.risks?.length;
  const items = (plan.risks || []).map((risk) => createElement('li', 'mb-2', risk));
  document.querySelector('#risks-list').replaceChildren(...items);
}

function renderNextSteps(plan) {
  const items = plan.nextSteps.map((step) => createElement('li', '', step));
  document.querySelector('#next-step-list').replaceChildren(...items);
}

function renderResult() {
  const { plan, meta } = currentRecord;
  document.querySelector('#result-goal').textContent = `${plan.goalLabel}方向`;
  document.querySelector('#result-summary').textContent = `围绕${plan.profile.goal}目标，优先突破${plan.priorities[0].name}，分阶段推进学习与目标实践。`;
  document.querySelector('#result-identity').textContent = `${plan.profile.grade} · ${plan.profile.major}`;
  document.querySelector('#result-hours').textContent = `${plan.profile.weeklyHours} 小时`;
  document.querySelector('#result-priority-count').textContent = `${plan.priorities.length} 门`;
  const notice = document.querySelector('#engine-notice');
  notice.textContent = meta.message;
  notice.className = `alert no-print ${meta.fallback ? 'alert-warning' : meta.engine === 'dify' ? 'alert-success' : 'alert-info'}`;
  document.querySelector('#result-disclaimer').textContent = `${meta.message}，仅供学习安排参考。重要决策请进一步咨询辅导员或专业教师。`;
  renderAnalysis(plan);
  renderPriorities(plan);
  renderPhases();
  renderRhythm(plan);
  renderWeeklyTemplate(plan);
  renderRisks(plan);
  renderNextSteps(plan);
  reviewInput.value = currentRecord.review;
  document.querySelector('#review-save-status').textContent = '输入后自动保存';
}

function updateLibraryCount() {
  document.querySelector('#library-count').textContent = readPlannerState().plans.length;
}

function activateRecord(record, preserveDraft = false) {
  currentRecord = record;
  if (!preserveDraft) clearProfileDraft();
  const profile = { ...record.plan.profile, courses: record.plan.courses?.join('、') || record.plan.profile.courses };
  fillForm(profile);
  renderResult();
  updateLibraryCount();
}

async function generate(profile) {
  if (isGenerating) return;
  setGenerating(true);
  formError.hidden = true;
  try {
    const result = await requestPlan(profile, 'dify');
    const stored = createStoredPlan(result.plan, result.meta);
    activateRecord(stored.record);
    showView('result');
    if (!stored.persisted) showToast('浏览器存储不可用，本次规划仅在当前页面保留');
  } catch {
    formError.textContent = '暂时无法生成规划，请检查填写内容后重试。';
    formError.hidden = false;
    if (!document.querySelector('#form-view').hidden) showView('form');
    showToast('生成失败，请稍后重试');
  } finally {
    setGenerating(false);
  }
}

function renderLibrary() {
  const state = readPlannerState();
  const container = document.querySelector('#saved-plan-list');
  updateLibraryCount();
  if (!state.plans.length) {
    const empty = createElement('div', 'empty-state');
    empty.append(createIcon('books'), createElement('h3', 'mt-3', '还没有保存的规划'), createElement('p', 'text-secondary', '生成第一份规划后，会自动出现在这里。'));
    container.replaceChildren(empty);
    return;
  }
  const cards = state.plans.map((record) => {
    const progress = calculateTaskProgress(record.plan, record.completedTasks);
    const column = createElement('div', 'col-md-6 col-xl-4');
    const card = createElement('article', 'card saved-plan-card');
    const body = createElement('div', 'card-body');
    const title = createElement('div', 'd-flex align-items-start justify-content-between gap-2 mb-2');
    title.append(createElement('h3', 'card-title mb-0', record.title));
    if (record.id === currentRecord?.id) title.append(createElement('span', 'badge bg-green-lt', '当前'));
    const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(record.updatedAt));
    const progressHeading = createElement('div', 'd-flex justify-content-between mb-1');
    progressHeading.append(createElement('small', 'text-secondary', '任务进度'), createElement('strong', '', `${progress.completed}/${progress.total}`));
    const bar = createElement('div', 'progress mb-4');
    const fill = createElement('div', 'progress-bar');
    fill.style.width = `${progress.percent}%`;
    bar.append(fill);
    const actions = createElement('div', 'card-actions d-flex gap-2');
    const open = createElement('button', 'btn btn-primary flex-fill', '查看规划');
    open.type = 'button';
    open.addEventListener('click', () => {
      const selected = setActiveStoredPlan(record.id);
      if (selected) {
        activateRecord(selected);
        showView('result');
      }
    });
    const remove = createElement('button', 'btn btn-outline-danger', '删除');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      if (!window.confirm(`确定删除“${record.title}”吗？任务进度和复盘也会一并删除。`)) return;
      const result = deleteStoredPlan(record.id);
      if (currentRecord?.id === record.id) {
        currentRecord = result.state.plans.find((plan) => plan.id === result.state.activePlanId) || null;
        if (currentRecord) activateRecord(currentRecord);
      }
      renderLibrary();
      showToast('规划已删除');
    });
    actions.append(open, remove);
    body.append(title, createElement('p', 'text-secondary small', `${date} 更新`), progressHeading, bar, actions);
    card.append(body);
    column.append(card);
    return column;
  });
  container.replaceChildren(...cards);
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.bsTheme = normalized;
  const icon = normalized === 'dark' ? 'sun' : 'moon';
  document.querySelector('#theme-icon').style.setProperty('--icon', `url("/vendor/tabler/icons/${icon}.svg")`);
  document.querySelector('#theme-toggle').setAttribute('aria-label', normalized === 'dark' ? '切换浅色模式' : '切换暗色模式');
  try { localStorage.setItem('zhiya.theme', normalized); } catch {}
}

document.querySelectorAll('[data-route]').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.route === 'form') showFormStep(1);
    showView(button.dataset.route);
  });
});

document.querySelector('#library-toggle').addEventListener('click', () => showView('library'));
document.querySelector('#theme-toggle').addEventListener('click', () => applyTheme(document.documentElement.dataset.bsTheme === 'dark' ? 'light' : 'dark'));
document.querySelector('#home-sample').addEventListener('click', async () => {
  fillForm(sampleProfile);
  await generate(sampleProfile);
});
document.querySelector('#fill-sample').addEventListener('click', () => {
  fillForm(sampleProfile);
  saveDraft();
  showFormStep(1);
  document.querySelector('#major').focus();
});
document.querySelector('#form-next').addEventListener('click', () => {
  if (validateCurrentStep()) showFormStep(currentFormStep + 1);
});
document.querySelector('#form-prev').addEventListener('click', () => showFormStep(currentFormStep - 1));

document.querySelectorAll('[data-hours]').forEach((button) => {
  button.addEventListener('click', () => {
    hoursInput.value = button.dataset.hours;
    updateHoursOutput();
    saveDraft();
  });
});
hoursInput.addEventListener('input', updateHoursOutput);
form.addEventListener('input', saveDraft);
form.addEventListener('change', saveDraft);

document.querySelector('#toggle-import').addEventListener('click', () => {
  const panel = document.querySelector('#import-panel');
  const button = document.querySelector('#toggle-import');
  panel.hidden = !panel.hidden;
  button.setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) document.querySelector('#curriculum-text').focus();
});

document.querySelector('#extract-courses').addEventListener('click', () => {
  const status = document.querySelector('#import-status');
  const courses = extractCourses(document.querySelector('#curriculum-text').value);
  status.hidden = false;
  status.className = `alert mb-0 mt-3 ${courses.length ? 'alert-success' : 'alert-warning'}`;
  if (!courses.length) {
    status.textContent = '暂未识别出课程名。请尝试按“一行一门课程”粘贴，或直接在课程输入框中手动填写。';
    return;
  }
  document.querySelector('#courses').value = courses.join('、');
  document.querySelector('#courses').dispatchEvent(new Event('input', { bubbles: true }));
  status.textContent = `已提取 ${courses.length} 门课程并填入课程输入框，请核对后手动调整。`;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.checkValidity()) {
    form.reportValidity();
    formError.textContent = '请补全必填信息，并确认每周学习时间在 1–60 小时之间。';
    formError.hidden = false;
    return;
  }
  await generate(getProfile());
});

reviewInput.addEventListener('input', () => {
  const recordId = currentRecord?.id;
  const review = reviewInput.value;
  clearTimeout(reviewSaveTimer);
  document.querySelector('#review-save-status').textContent = '正在保存…';
  reviewSaveTimer = setTimeout(() => {
    if (!recordId || currentRecord?.id !== recordId) return;
    const result = updateStoredPlan(recordId, { review });
    currentRecord = result.record || { ...currentRecord, review };
    document.querySelector('#review-save-status').textContent = result.persisted ? '已自动保存到本机' : '存储不可用，本次仅暂存于页面';
  }, 300);
});
reviewInput.addEventListener('blur', () => {
  if (!currentRecord) return;
  clearTimeout(reviewSaveTimer);
  const review = reviewInput.value;
  const result = updateStoredPlan(currentRecord.id, { review });
  currentRecord = result.record || { ...currentRecord, review };
  document.querySelector('#review-save-status').textContent = result.persisted ? '已自动保存到本机' : '存储不可用，本次仅暂存于页面';
});

document.querySelector('#restart').addEventListener('click', () => {
  form.reset();
  clearProfileDraft();
  hoursInput.value = 12;
  updateHoursOutput();
  currentRecord = null;
  setActiveStoredPlan(null);
  showFormStep(1);
  showView('home');
});
document.querySelector('#print-plan').addEventListener('click', () => window.print());
window.addEventListener('popstate', () => showView(window.location.hash.slice(1) || 'home', false));

const activeRecord = getActiveStoredPlan();
if (activeRecord) activateRecord(activeRecord, true);
const draft = readProfileDraft();
if (draft) fillForm(draft.profile);
applyTheme(document.documentElement.dataset.bsTheme);
updateLibraryCount();
showFormStep(1);
showView(window.location.hash.slice(1) || 'home', false);