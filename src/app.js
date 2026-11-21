import { requestPlan } from './api.js';
import { extractCourses } from './course-parser.js';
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
const libraryDialog = document.querySelector('#library-dialog');
const reviewInput = document.querySelector('#weekly-review');
const views = [...document.querySelectorAll('[data-view]')];
const steps = [...document.querySelectorAll('[data-step]')];
let currentRecord = null;
let reviewSaveTimer;
let toastTimer;
let isGenerating = false;

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function showView(viewName, updateHistory = true) {
  const validView = views.some((view) => view.dataset.view === viewName) ? viewName : 'home';
  if (validView === 'result' && !currentRecord) {
    showView('form', updateHistory);
    return;
  }
  views.forEach((view) => { view.hidden = view.dataset.view !== validView; });
  steps.forEach((step) => step.classList.toggle('is-active', step.dataset.step === validView));
  if (updateHistory && window.location.hash !== `#${validView}`) window.history.pushState({ view: validView }, '', `#${validView}`);
  const titles = { home: '知涯 · 学业规划助手', form: '填写学习现状 · 知涯', result: '我的 12 周规划 · 知涯' };
  document.title = titles[validView];
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function fillForm(profile, engine = 'rule') {
  form.elements.major.value = profile.major || '';
  form.elements.grade.value = profile.grade || '';
  form.elements.courses.value = profile.courses || '';
  form.elements.performance.value = profile.performance || '';
  form.elements.goal.value = profile.goal || '就业';
  form.elements.weeklyHours.value = profile.weeklyHours || 12;
  form.elements.notes.value = profile.notes || '';
  form.elements.engine.value = engine;
  updateHoursOutput();
  formError.hidden = true;
}

function updateHoursOutput() {
  hoursOutput.value = `${hoursInput.value || 0} 小时 / 周`;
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
  saveProfileDraft(getProfile(), form.elements.engine.value || 'rule');
}

function setGenerating(generating) {
  isGenerating = generating;
  generateButton.disabled = generating;
  document.querySelector('#home-sample').disabled = generating;
  generateButton.replaceChildren(document.createTextNode(generating ? '正在生成规划…' : '生成我的规划 →'));
}

function renderAnalysis(plan) {
  const cards = plan.analysis.map((item, index) => {
    const card = createElement('article', 'analysis-card');
    const top = createElement('div', 'analysis-card-top');
    top.append(createElement('span', 'analysis-index', `0${index + 1}`), createElement('span', 'analysis-label', item.label));
    card.append(top, createElement('h3', '', item.title), createElement('p', '', item.content));
    return card;
  });
  document.querySelector('#analysis-list').replaceChildren(...cards);
}

function renderPriorities(plan) {
  const maxHours = Math.max(...plan.priorities.map((item) => item.weeklyHours));
  const cards = plan.priorities.map((item, index) => {
    const card = createElement('article', 'priority-card');
    const body = createElement('div', 'priority-body');
    const heading = createElement('div', 'priority-heading');
    heading.append(createElement('h3', '', item.name), createElement('span', 'priority-level', item.level));
    body.append(heading, createElement('p', '', item.reason), createElement('p', 'priority-action', `本周行动：${item.action}`));
    const time = createElement('div', 'priority-time');
    time.append(createElement('strong', '', `${item.weeklyHours}`), createElement('span', '', '小时 / 周'));
    const meter = createElement('div', 'priority-meter');
    const meterFill = createElement('span');
    meterFill.style.width = `${Math.max(12, item.weeklyHours / maxHours * 100)}%`;
    meter.append(meterFill);
    time.append(meter);
    card.append(createElement('span', 'priority-number', `0${index + 1}`), body, time);
    return card;
  });
  document.querySelector('#priority-list').replaceChildren(...cards);
}

function handleTaskChange(event) {
  if (!currentRecord) return;
  const checkbox = event.currentTarget;
  const completedTasks = { ...currentRecord.completedTasks, [checkbox.dataset.taskId]: checkbox.checked };
  const result = updateStoredPlan(currentRecord.id, { completedTasks });
  currentRecord = result.record || { ...currentRecord, completedTasks };
  updateProgress();
  if (!result.persisted) showToast('浏览器存储不可用，本次勾选仅在当前页面保留');
}

function renderPhases() {
  const { plan, completedTasks } = currentRecord;
  const cards = plan.phases.map((phase, phaseIndex) => {
    const card = createElement('article', 'phase-card');
    const top = createElement('div', 'phase-card-top');
    top.append(createElement('span', 'phase-period', phase.period), createElement('span', `phase-number`, `0${phaseIndex + 1}`));
    const phaseHeading = createElement('div', 'phase-heading-row');
    phaseHeading.append(createElement('h3', '', phase.title), createElement('span', 'phase-progress', ''));
    phaseHeading.querySelector('.phase-progress').id = `phase-progress-${phaseIndex}`;
    const list = document.createElement('ul');
    phase.tasks.forEach((task, taskIndex) => {
      const item = createElement('li', 'task-item');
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
    const outcome = createElement('div', 'phase-outcome');
    outcome.append(createElement('strong', '', '阶段成果'), createElement('p', '', phase.outcome));
    card.append(top, phaseHeading, createElement('p', 'phase-focus', phase.focus), list, outcome);
    return card;
  });
  document.querySelector('#phase-list').replaceChildren(...cards);
  updateProgress();
}

function updateProgress() {
  if (!currentRecord) return;
  const progress = calculateTaskProgress(currentRecord.plan, currentRecord.completedTasks);
  document.querySelector('#task-progress-text').textContent = `${progress.completed}/${progress.total}`;
  document.querySelector('#task-progress-bar').value = progress.percent;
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
    const heading = createElement('div', 'rhythm-item-heading');
    heading.append(createElement('strong', '', item.name), createElement('span', '', `${item.hours} 小时 · ${item.percent}%`));
    const bar = createElement('div', 'rhythm-bar');
    const fill = createElement('span');
    fill.style.width = `${item.percent}%`;
    bar.append(fill);
    row.append(heading, bar, createElement('p', '', item.description));
    return row;
  });
  document.querySelector('#rhythm-list').replaceChildren(...items);
}

function renderNextSteps(plan) {
  const items = plan.nextSteps.map((step, index) => {
    const item = document.createElement('li');
    item.append(createElement('span', '', `0${index + 1}`), createElement('p', '', step));
    return item;
  });
  document.querySelector('#next-step-list').replaceChildren(...items);
}

function renderResult() {
  const { plan, meta } = currentRecord;
  document.querySelector('#result-goal').textContent = `${plan.goalLabel}方向`;
  document.querySelector('#result-summary').textContent = `围绕${plan.profile.goal}目标，优先突破${plan.priorities[0].name}，用三个阶段把课程学习与目标实践连接起来。`;
  document.querySelector('#result-identity').textContent = `${plan.profile.grade} · ${plan.profile.major}`;
  document.querySelector('#result-hours').textContent = `${plan.profile.weeklyHours} 小时`;
  document.querySelector('#result-priority-count').textContent = `${plan.priorities.length} 门`;
  const notice = document.querySelector('#engine-notice');
  notice.textContent = meta.message;
  notice.dataset.engine = meta.engine;
  notice.classList.toggle('is-fallback', Boolean(meta.fallback));
  document.querySelector('#result-disclaimer').textContent = `${meta.message}，仅供学习安排参考。涉及转专业、升学等重要决策时，请进一步咨询辅导员或专业教师。`;
  renderAnalysis(plan);
  renderPriorities(plan);
  renderPhases();
  renderRhythm(plan);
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
  const profile = { ...record.plan.profile, courses: record.plan.courses.join('、') };
  fillForm(profile, record.meta.requestedEngine || 'rule');
  renderResult();
  updateLibraryCount();
}

async function generate(profile, engine) {
  if (isGenerating) return;
  setGenerating(true);
  formError.hidden = true;
  try {
    const result = await requestPlan(profile, engine);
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
    container.replaceChildren(createElement('p', 'library-empty', '还没有保存的规划。生成第一份规划后，会自动出现在这里。'));
    return;
  }
  const items = state.plans.map((record) => {
    const item = createElement('article', 'saved-plan-item');
    const main = createElement('button', 'saved-plan-open');
    main.type = 'button';
    const title = createElement('span', 'saved-plan-title');
    title.append(createElement('strong', '', record.title));
    if (record.id === currentRecord?.id) title.append(createElement('span', 'current-plan-badge', '当前'));
    const progress = calculateTaskProgress(record.plan, record.completedTasks);
    const date = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(record.updatedAt));
    main.append(title, createElement('small', '', `${date} · 任务 ${progress.completed}/${progress.total}`));
    main.addEventListener('click', () => {
      const selected = setActiveStoredPlan(record.id);
      if (selected) {
        activateRecord(selected);
        libraryDialog.close();
        showView('result');
      }
    });
    const remove = createElement('button', 'saved-plan-delete', '删除');
    remove.type = 'button';
    remove.setAttribute('aria-label', `删除${record.title}`);
    remove.addEventListener('click', () => {
      if (!window.confirm(`确定删除“${record.title}”吗？任务进度和复盘也会一并删除。`)) return;
      const result = deleteStoredPlan(record.id);
      if (currentRecord?.id === record.id) {
        currentRecord = result.state.plans.find((plan) => plan.id === result.state.activePlanId) || null;
        if (currentRecord) activateRecord(currentRecord);
        else showView('home');
      }
      renderLibrary();
      showToast('规划已删除');
    });
    item.append(main, remove);
    return item;
  });
  container.replaceChildren(...items);
}

document.querySelectorAll('[data-route]').forEach((button) => {
  button.addEventListener('click', () => showView(button.dataset.route));
});

document.querySelector('#home-sample').addEventListener('click', async () => {
  fillForm(sampleProfile, 'rule');
  await generate(sampleProfile, 'rule');
});

document.querySelector('#fill-sample').addEventListener('click', () => {
  fillForm(sampleProfile, form.elements.engine.value || 'rule');
  saveDraft();
  document.querySelector('#major').focus();
});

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
  button.textContent = panel.hidden ? '导入培养方案' : '收起导入';
  if (!panel.hidden) document.querySelector('#curriculum-text').focus();
});

document.querySelector('#extract-courses').addEventListener('click', () => {
  const status = document.querySelector('#import-status');
  const courses = extractCourses(document.querySelector('#curriculum-text').value);
  status.hidden = false;
  status.classList.toggle('is-error', !courses.length);
  if (!courses.length) {
    status.textContent = '暂未识别出课程名。请尝试按“一行一门课程”粘贴，或直接在课程输入框中手动填写。';
    return;
  }
  document.querySelector('#courses').value = courses.join('、');
  status.textContent = `已提取 ${courses.length} 门课程并填入课程输入框，请核对后手动调整。`;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.hidden = true;
  if (!form.checkValidity()) {
    form.reportValidity();
    formError.textContent = '请补全必填信息，并确认每周学习时间在 1–60 小时之间。';
    formError.hidden = false;
    return;
  }
  await generate(getProfile(), form.elements.engine.value || 'rule');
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

document.querySelector('#library-toggle').addEventListener('click', () => {
  renderLibrary();
  libraryDialog.showModal();
});

document.querySelector('#library-close').addEventListener('click', () => libraryDialog.close());
libraryDialog.addEventListener('click', (event) => {
  if (event.target === libraryDialog) libraryDialog.close();
});

document.querySelector('#restart').addEventListener('click', () => {
  form.reset();
  clearProfileDraft();
  hoursInput.value = 12;
  updateHoursOutput();
  currentRecord = null;
  setActiveStoredPlan(null);
  showView('home');
});

document.querySelector('#print-plan').addEventListener('click', () => window.print());
window.addEventListener('popstate', () => showView(window.location.hash.slice(1) || 'home', false));

const activeRecord = getActiveStoredPlan();
if (activeRecord) activateRecord(activeRecord, true);
const draft = readProfileDraft();
if (draft) fillForm(draft.profile, draft.engine);
updateLibraryCount();
showView(window.location.hash.slice(1) || 'home', false);