import { generatePlan } from './planner.js';
import { sampleProfile } from './sample-data.js';

const form = document.querySelector('#planner-form');
const hoursInput = document.querySelector('#weekly-hours');
const hoursOutput = document.querySelector('#hours-output');
const formError = document.querySelector('#form-error');
const views = [...document.querySelectorAll('[data-view]')];
const steps = [...document.querySelectorAll('[data-step]')];
let currentPlan = null;

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showView(viewName, updateHistory = true) {
  const validView = views.some((view) => view.dataset.view === viewName) ? viewName : 'home';
  if (validView === 'result' && !currentPlan) {
    showView('form', updateHistory);
    return;
  }
  views.forEach((view) => {
    view.hidden = view.dataset.view !== validView;
  });
  steps.forEach((step) => step.classList.toggle('is-active', step.dataset.step === validView));
  if (updateHistory && window.location.hash !== `#${validView}`) {
    window.history.pushState({ view: validView }, '', `#${validView}`);
  }
  const titles = { home: '知涯 · 学业规划助手', form: '填写学习现状 · 知涯', result: '我的 12 周规划 · 知涯' };
  document.title = titles[validView];
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function fillForm(profile) {
  form.elements.major.value = profile.major;
  form.elements.grade.value = profile.grade;
  form.elements.courses.value = profile.courses;
  form.elements.performance.value = profile.performance;
  form.elements.goal.value = profile.goal;
  form.elements.weeklyHours.value = profile.weeklyHours;
  form.elements.notes.value = profile.notes;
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

function renderAnalysis(plan) {
  const container = document.querySelector('#analysis-list');
  const cards = plan.analysis.map((item, index) => {
    const card = createElement('article', 'analysis-card');
    const top = createElement('div', 'analysis-card-top');
    top.append(createElement('span', 'analysis-index', `0${index + 1}`), createElement('span', 'analysis-label', item.label));
    card.append(top, createElement('h3', '', item.title), createElement('p', '', item.content));
    return card;
  });
  container.replaceChildren(...cards);
}

function renderPriorities(plan) {
  const container = document.querySelector('#priority-list');
  const maxHours = Math.max(...plan.priorities.map((item) => item.weeklyHours));
  const cards = plan.priorities.map((item, index) => {
    const card = createElement('article', 'priority-card');
    const number = createElement('span', 'priority-number', `0${index + 1}`);
    const body = createElement('div', 'priority-body');
    const heading = createElement('div', 'priority-heading');
    heading.append(createElement('h3', '', item.name), createElement('span', 'priority-level', item.level));
    const action = createElement('p', 'priority-action', `本周行动：${item.action}`);
    body.append(heading, createElement('p', '', item.reason), action);
    const time = createElement('div', 'priority-time');
    time.append(createElement('strong', '', `${item.weeklyHours}`), createElement('span', '', '小时 / 周'));
    const meter = createElement('div', 'priority-meter');
    const meterFill = createElement('span');
    meterFill.style.width = `${Math.max(12, item.weeklyHours / maxHours * 100)}%`;
    meter.append(meterFill);
    time.append(meter);
    card.append(number, body, time);
    return card;
  });
  container.replaceChildren(...cards);
}

function renderPhases(plan) {
  const container = document.querySelector('#phase-list');
  const cards = plan.phases.map((phase, index) => {
    const card = createElement('article', 'phase-card');
    const top = createElement('div', 'phase-card-top');
    top.append(createElement('span', 'phase-period', phase.period), createElement('span', 'phase-number', `0${index + 1}`));
    const list = document.createElement('ul');
    phase.tasks.forEach((task) => list.append(createElement('li', '', task)));
    const outcome = createElement('div', 'phase-outcome');
    outcome.append(createElement('strong', '', '阶段成果'), createElement('p', '', phase.outcome));
    card.append(top, createElement('h3', '', phase.title), createElement('p', 'phase-focus', phase.focus), list, outcome);
    return card;
  });
  container.replaceChildren(...cards);
}

function renderRhythm(plan) {
  const container = document.querySelector('#rhythm-list');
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
  container.replaceChildren(...items);
}

function renderNextSteps(plan) {
  const container = document.querySelector('#next-step-list');
  const items = plan.nextSteps.map((step, index) => {
    const item = document.createElement('li');
    item.append(createElement('span', '', `0${index + 1}`), createElement('p', '', step));
    return item;
  });
  container.replaceChildren(...items);
}

function renderResult(plan) {
  document.querySelector('#result-goal').textContent = `${plan.goalLabel}方向`;
  document.querySelector('#result-summary').textContent = `围绕${plan.profile.goal}目标，优先突破${plan.priorities[0].name}，用三个阶段把课程学习与目标实践连接起来。`;
  document.querySelector('#result-identity').textContent = `${plan.profile.grade} · ${plan.profile.major}`;
  document.querySelector('#result-hours').textContent = `${plan.profile.weeklyHours} 小时`;
  document.querySelector('#result-priority-count').textContent = `${plan.priorities.length} 门`;
  renderAnalysis(plan);
  renderPriorities(plan);
  renderPhases(plan);
  renderRhythm(plan);
  renderNextSteps(plan);
}

document.querySelectorAll('[data-route]').forEach((button) => {
  button.addEventListener('click', () => showView(button.dataset.route));
});

document.querySelector('#home-sample').addEventListener('click', () => {
  fillForm(sampleProfile);
  currentPlan = generatePlan(sampleProfile);
  renderResult(currentPlan);
  showView('result');
});

document.querySelector('#fill-sample').addEventListener('click', () => {
  fillForm(sampleProfile);
  document.querySelector('#major').focus();
});

document.querySelectorAll('[data-hours]').forEach((button) => {
  button.addEventListener('click', () => {
    hoursInput.value = button.dataset.hours;
    updateHoursOutput();
  });
});

hoursInput.addEventListener('input', updateHoursOutput);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  formError.hidden = true;
  if (!form.checkValidity()) {
    form.reportValidity();
    formError.textContent = '请补全必填信息，并确认每周学习时间在 1–60 小时之间。';
    formError.hidden = false;
    return;
  }
  try {
    currentPlan = generatePlan(getProfile());
    renderResult(currentPlan);
    showView('result');
  } catch {
    formError.textContent = '暂时无法生成规划，请检查填写内容后重试。';
    formError.hidden = false;
  }
});

document.querySelector('#restart').addEventListener('click', () => {
  form.reset();
  hoursInput.value = 12;
  updateHoursOutput();
  currentPlan = null;
  showView('home');
});

document.querySelector('#print-plan').addEventListener('click', () => window.print());

window.addEventListener('popstate', () => {
  showView(window.location.hash.slice(1) || 'home', false);
});

showView(window.location.hash.slice(1) || 'home', false);