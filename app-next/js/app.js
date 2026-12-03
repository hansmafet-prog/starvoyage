/* ===== 星航 StarVoyage · 应用核心（原生 JS，零依赖） ===== */
import { INTRO_LINES, QUICK_ASKS, DIRECTIONS, EXPLORE_TOPICS, DIRECTION_INTERESTS, ROADMAP, CALENDAR, WEEK_TEMPLATE, MOODS } from './data.js';
import { extractCourses } from '/shared/course-parser.js';
import { generatePlan } from '/shared/planner.js';
import {
  createSnapshot, pauseSnapshot, resumeSnapshot, tickSnapshot, restoreDecision,
  buildFinalSession, resolveOutcome, remainingSeconds, remainingBreakSeconds
} from '/shared/focus.js';
import { addDays, addMonths, mondayOf, diffDays, rangeDayCount, toLocalDateKey, isValidIsoDate } from '/shared/dates.js';
import {
  buildRangeContext, rangeMetrics, streakDays, planVsActual, compareToPrevious,
  effectiveByDay, buildReviewCsv, formatRangeLabel, sessionTargetLabel,
  allocateMinutes, buildPieSlices, normalizePercent, isUnallocatedKey, QUADRANTS
} from '/shared/stats.js';
import { Cloud } from './cloud.js';
import { initSpaceFx } from './space-fx.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- 状态 ---------- */
const KEY = 'xinghang_v1';
const def = () => ({
  plans: [], done: {}, xp: 0, streak: 0, lastCheck: '', reviews: [], chats: [], schedules: [], pomo: { date: today(), n: 0 }, theme: 'dark', introSeen: false,
  settings: { pomoMin: 25, breakMin: 5, dailyGoal: 120, buffer: 480, notify: false },
  focus: { active: null, sessions: [], breakUntilMs: 0 },
  taskMeta: {},
  explore: {}
});
let S = load();
let cloud;
function load() {
  try {
    const s = { ...def(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    s.settings = { ...def().settings, ...(s.settings || {}) };
    s.focus = { ...def().focus, ...(s.focus || {}) };
    s.taskMeta = s.taskMeta || {};
    s.explore = s.explore || {};
    return s;
  } catch { return def(); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); paintXp(); if (cloud) cloud.scheduleSave(); }
function paintXp() { $('#xpChip').textContent = `Lv.${Math.floor(S.xp / 100) + 1} · ${S.xp} XP`; }

/* ---------- 提示 / 彩带 / 星野 ---------- */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }

const cCanvas = $('#confetti'); const cCtx = cCanvas.getContext('2d'); let cParts = []; let cRun = false;
function confetti(n = 130) {
  cCanvas.width = innerWidth; cCanvas.height = innerHeight;
  const colors = ['#2dd4bf', '#8b5cf6', '#fbbf24', '#fb7185', '#38bdf8', '#ffffff'];
  for (let i = 0; i < n; i++) cParts.push({ x: innerWidth / 2 + (Math.random() - .5) * 240, y: innerHeight * .38, vx: (Math.random() - .5) * 11, vy: -Math.random() * 11 - 3, g: .32, s: Math.random() * 7 + 4, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, c: colors[i % colors.length], l: 1 });
  if (!cRun) { cRun = true; requestAnimationFrame(cTick); }
}
function cTick() {
  cCtx.clearRect(0, 0, cCanvas.width, cCanvas.height);
  cParts = cParts.filter((p) => p.l > 0);
  for (const p of cParts) { p.x += p.vx; p.y += p.vy; p.vy += p.g; p.r += p.vr; p.l -= .011; cCtx.save(); cCtx.globalAlpha = Math.max(p.l, 0); cCtx.translate(p.x, p.y); cCtx.rotate(p.r); cCtx.fillStyle = p.c; cCtx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * .62); cCtx.restore(); }
  if (cParts.length) requestAnimationFrame(cTick); else { cRun = false; cCtx.clearRect(0, 0, cCanvas.width, cCanvas.height); }
}

const sCanvas = $('#stars'); const sCtx = sCanvas.getContext('2d'); let stars = []; let mx = 0, my = 0;
function starInit() { sCanvas.width = innerWidth; sCanvas.height = innerHeight; stars = Array.from({ length: 150 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 1.5 + .3, p: Math.random() * Math.PI * 2, v: Math.random() * .12 + .03 })); }
function starTick(t) {
  sCtx.clearRect(0, 0, sCanvas.width, sCanvas.height);
  const light = document.documentElement.dataset.theme === 'light';
  for (const s of stars) {
    s.y -= s.v; if (s.y < -4) s.y = innerHeight + 4;
    const a = (Math.sin(t / 900 + s.p) + 1) / 2 * .7 + .15;
    sCtx.globalAlpha = light ? a * .35 : a;
    sCtx.fillStyle = light ? '#5b6ba8' : '#dfe9ff';
    sCtx.beginPath(); sCtx.arc(s.x + mx * s.r * 6, s.y + my * s.r * 6, s.r, 0, 7); sCtx.fill();
  }
  sCtx.globalAlpha = 1; requestAnimationFrame(starTick);
}
addEventListener('resize', () => { starInit(); cCanvas.width = innerWidth; cCanvas.height = innerHeight; });
addEventListener('mousemove', (e) => { mx = (e.clientX / innerWidth - .5); my = (e.clientY / innerHeight - .5); });
starInit(); requestAnimationFrame(starTick);

initSpaceFx($('#spaceFx'));

/* ---------- 滚动显现 ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .1 });
const watch = () => $$('.rv:not(.in)').forEach((n) => io.observe(n));

/* ---------- 进场动画 ---------- */
let introTimers = [];
function playIntro() {
  const box = $('#intro'); box.classList.remove('bye');
  const dots = $$('#introDots i'); let step = 0;
  const clearAll = () => { introTimers.forEach(clearTimeout); introTimers = []; };
  const later = (fn, ms) => introTimers.push(setTimeout(fn, ms));
  function show(i) {
    step = i; const L = INTRO_LINES[i];
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
    const h = $('#introHello'); h.textContent = ''; $('#introSub').textContent = ''; $('#introChips').innerHTML = '';
    $('#introEnter').classList.remove('on');
    let k = 0;
    const type = () => { if (k <= L.hello.length) { h.textContent = L.hello.slice(0, k++); later(type, 52); } else later(() => { $('#introSub').textContent = L.sub; L.chips.forEach((c, j) => { const s = document.createElement('span'); s.textContent = c; $('#introChips').appendChild(s); later(() => s.classList.add('on'), 200 + j * 160); }); later(() => { if (i < INTRO_LINES.length - 1) show(i + 1); else $('#introEnter').classList.add('on'); }, L.chips.length ? 1600 : 1900); }, 350); };
    type();
  }
  clearAll(); show(0);
  const end = () => { clearAll(); box.classList.add('bye'); S.introSeen = true; save(); };
  $('#introEnter').onclick = end; $('#introSkip').onclick = end;
}
if (!S.introSeen) playIntro(); else $('#intro').classList.add('bye');
$('#replayIntro').onclick = () => { scrollTo({ top: 0 }); playIntro(); };

/* ---------- 路由 / 主题 ---------- */
function go(v) {
  if (cgState.dialogIndex !== null) closeGuideDialog();
  $$('#nav button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
  scrollTo({ top: 0, behavior: 'smooth' }); watch();
  if (v === 'home') paintHome();
  if (v === 'tasks') paintTasks();
  if (v === 'review') paintReview();
  if (v === 'plan') paintPlanList();
  if (v === 'focus') paintFocusAll();
  if (v === 'chat') setTimeout(() => $('#chatInput').focus(), 300);
}
$$('#nav button[data-v]').forEach((b) => b.onclick = () => go(b.dataset.v));
$$('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
function setTheme(t) { document.documentElement.dataset.theme = t; S.theme = t; save(); }
setTheme(S.theme || 'dark');
$('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------- 引擎状态 ---------- */
let ENGINE = { maas: false };
fetch('api/health').then((r) => r.json()).then((h) => { ENGINE = h; paintEngine(); }).catch(() => paintEngine());
function paintEngine() {
  const txt = ENGINE.maas ? `大模型已配置 · ${ENGINE.model || 'AI'}` : '本地规则引擎 · 离线兜底';
  $('#engineTag').textContent = txt; $('#chatEngineTag').textContent = txt; $('#planEngineTag').textContent = txt;
}

/* ---------- 首页 ---------- */
const ICONS = {
  chat: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M9 11h6M9 14h4"/></svg>',
  plan: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l2.4 6.2L21 9l-5 4.4L17.5 21 12 17.3 6.5 21 8 13.4 3 9l6.6-.8z"/></svg>',
  road: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8 19h7a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8h7"/></svg>',
  check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" x2="18" y2="18" rx="4"/><path d="M8 13l3 3 5-6"/></svg>',
  review: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/></svg>',
  explore: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
  focus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
  shield: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M9 12l2 2 4-4"/></svg>'
};
const ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const FEAT_SKY = ['14% 22%', '40% 64%', '68% 18%', '92% 72%', '24% 84%', '56% 36%', '80% 48%', '6% 58%'];
const FEATS = [
  ['chat', 'AI 生涯顾问', '流式对话，保研/就业/考公/竞赛/学习方法随问随答。', 'linear-gradient(135deg,#2dd4bf,#38bdf8)', 'chat'],
  ['plan', '智能学习规划', '大模型排出 12 周航线：优先级、阶段任务、周模板、风险提醒。', 'linear-gradient(135deg,#8b5cf6,#fb7185)', 'plan'],
  ['road', '四年路线图', '五条毕业航线的学期里程碑 + 全年赛事证书窗口日历。', 'linear-gradient(135deg,#38bdf8,#8b5cf6)', 'road'],
  ['check', '任务打卡 XP', '四象限分组 + 逾期红标，勾任务攒 XP、连击升级，彩带庆祝每一次完成。', 'linear-gradient(135deg,#fbbf24,#fb7185)', 'tasks'],
  ['review', '复盘统计', '日/周/月硬数字：趋势、计划vs实际、环比、CSV 导出，再加 AI 点评。', 'linear-gradient(135deg,#2dd4bf,#fbbf24)', 'review'],
  ['explore', '方向探索', '就业/读研/考公/出国/创业投入产出对比，一键深聊。', 'linear-gradient(135deg,#fb7185,#8b5cf6)', 'explore'],
  ['focus', '专注番茄钟', '时间戳计时：刷新/合盖回来继续走；放弃不计有效时长，完成 +5 XP。', 'linear-gradient(135deg,#38bdf8,#2dd4bf)', 'focus'],
  ['shield', '离线兜底 & 导出', '断网自动本地规则引擎；数据一键导出/导入/打印。', 'linear-gradient(135deg,#64748b,#38bdf8)', 'home']
];
function paintHome() {
  const doneN = Object.values(S.done).reduce((a, b) => a + b.length, 0);
  $('#homeStats').innerHTML = [
    [S.plans.length, '份航线规划'], [doneN, '个任务完成'], [S.streak, '天连击'], [S.xp, 'XP 能量']
  ].map(([b, s]) => `<div class="card stat"><b>${b}</b><span>${s}</span></div>`).join('');
  $('#featGrid').innerHTML = FEATS.map(([ic, t, p, g, v], i) => {
    const ac = g.split(',')[1].trim();
    return `<div class="card feat" data-go="${v}" role="button" tabindex="0" aria-label="${t}" style="--ac:${ac};--fg:radial-gradient(circle,${ac}44,transparent 70%);--bp:${FEAT_SKY[i % FEAT_SKY.length]};cursor:pointer">`
      + '<div class="sky"></div><div class="tint"></div><div class="veil"></div><div class="sheen"></div>'
      + `<span class="idx">${String(i + 1).padStart(2, '0')}</span>`
      + `<div class="ic" style="background:${g}">${ICONS[ic]}</div><h3>${t}</h3><p>${p}</p>`
      + `<span class="go">进入舱位${ARROW}</span></div>`;
  }).join('');
  $$('#featGrid [data-go]').forEach((n) => {
    n.onclick = () => go(n.dataset.go);
    n.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(n.dataset.go); } };
  });
  $('#stepGrid').innerHTML = [
    ['告诉星航你的课程与目标', '粘贴课表或手填课程、目标方向、每周可用时间。'],
    ['生成航线，每天打卡', '12 周阶段任务逐条勾选，XP 与连击实时累积。'],
    ['每周复盘，AI 校准', '复盘本周得失，桂小星给出下一周的航线修正。']
  ].map(([b, p]) => `<div class="card step"><div class="n"></div><div><b>${b}</b><p>${p}</p></div></div>`).join('');
  watch();
}

/* ---------- 流式客户端 ---------- */
async function stream(messages, onDelta, signal, onEvent) {
  const res = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }), signal });
  if (!res.ok || !res.body) throw new Error('stream bad');
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const ln of lines) {
      if (!ln.startsWith('data:')) continue;
      const payload = ln.slice(5).trim(); if (payload === '[DONE]') return;
      try {
        const j = JSON.parse(payload);
        if (j.error) throw new Error('upstream');
        if (j.agent_step) { onEvent?.({ step: j.agent_step }); continue; }
        if (j.agent_actions) { onEvent?.({ actions: j.agent_actions }); continue; }
        const d = j.choices?.[0]?.delta?.content; if (d) onDelta(d);
      } catch (error) { if (error.message === 'upstream') throw error; }
    }
  }
}
function mdLite(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^### (.+)$/gm, '<b>$1</b>').replace(/^- (.+)$/gm, '• $1');
}
/* 本地顾问兜底（离线演示） */
function localAdvisor(q) {
  const t = q;
  const pick = (k) => k.some((w) => t.includes(w));
  let body = '';
  if (pick(['保研', '读研', '考研'])) body = '**读研航线建议**\n- 大一：绩点是硬通货，高数/英语冲90+，四级一次过。\n- 大二：进实验室 + 大创/数学建模，攒科研经历。\n- 大三：夏令营材料（排名、英语、科研）提前一学期准备；考研线则大三下启动数学一轮。\n- 提醒：保研看前六学期排名，现在每一门课都算数。';
  else if (pick(['就业', '秋招', '实习', '工作'])) body = '**就业航线建议**\n- 大一：C语言/数据结构打牢，做第一个完整小项目。\n- 大二：选定技术栈，蓝桥杯/电赛首战，GitHub 保持提交。\n- 大三：日常实习→暑期实习（转正通道），简历迭代3版。\n- 大四上：9-11月秋招海投，先保底再冲高。';
  else if (pick(['四级', '六级', '英语'])) body = '**英语过级安排**\n- 词汇：每天40分钟高频词，循环3轮。\n- 真题：每周2套听力+阅读精析，错题归因。\n- 写作翻译：考前6周每周1篇+批改。\n- 节奏：考前3次全真模考卡时间。';
  else if (pick(['指针', 'C语言', 'c语言'])) body = '**指针 breakthrough**\n- 先画内存图：变量=盒子，指针=写着地址的纸条。\n- 三步练：①改值 ②遍历数组 ③函数传址交换。\n- 每天3道小题（改错/读程序写结果），一周见效。\n- 配合调试器单步看地址变化，比背书快十倍。';
  else if (pick(['考公', '考编', '选调'])) body = '**考公航线建议**\n- 大一：党员进程+学生干部经历启动，四级过线。\n- 大二：行测模块系统学，申论每周一篇。\n- 大三：刷题5000+，每周全真模考；核对广西岗位专业目录。\n- 大四：10月国考报名、次年3月区考，面试提前练。';
  else if (pick(['转专业', '自动化', '机器人'])) body = '**转方向准备**\n- 先查学校转专业政策与绩点门槛（大一末通常有一次窗口）。\n- 补课顺序：C语言→电路/数电→单片机/ROS入门。\n- 用竞赛证明兴趣：电赛、智能车、华为ICT大赛。\n- 找目标学院老师聊一次，比论坛信息准。';
  else if (pick(['竞赛', '蓝桥', '挑战杯', '互联网'])) body = '**竞赛选择建议**\n- 算法线：蓝桥杯（4月省赛）→ ACM 校队。\n- 科创线：大创→挑战杯（5月）→互联网+（6月报名）。\n- 硬件线：全国大学生电赛（7-8月）→ 华为ICT大赛（9-10月）。\n- 原则：一年主攻1-2项，作品可复用进简历与毕设。';
  else body = '**桂小星的通用建议**\n- 把目标拆成「本学期可验证」的小里程碑。\n- 每周固定3块整块时间给最重要的事。\n- 用打卡与复盘形成反馈闭环，别靠意志力硬撑。\n- 告诉我更具体的方向（保研/就业/考公/竞赛/某门课），我给你排详细航线。';
  return body + '\n\n（当前为本地规则引擎离线回答；配置大模型密钥后将由 AI 实时作答。）';
}
async function typewrite(text, onDelta) { for (const ch of text) { onDelta(ch); await new Promise((r) => setTimeout(r, 12)); } }

/* ---------- 聊天视图 ---------- */
function bubble(role, html) {
  const own = role === 'me' || role === 'user';
  const d = document.createElement('div'); d.className = 'msg ' + (own ? 'me' : 'ai');
  d.innerHTML = own ? `<div class="bub">${html}</div>` : `<div class="av"></div><div class="ai-body"><div class="bub">${html}</div></div>`;
  $('#chatLog').appendChild(d); $('#chatLog').scrollTop = 1e9; return d;
}
const VIEW_LABELS = { home: '首页', chat: 'AI 顾问', plan: '智能规划', tasks: '学习打卡', review: '每周复盘', road: '竞赛与成长', explore: '方向探索', focus: '专注舱' };
function createAgentTrace(ai) {
  const body = $('.ai-body', ai);
  const steps = document.createElement('div'); steps.className = 'agent-steps'; steps.hidden = true;
  if (body) body.prepend(steps);
  return steps;
}
function pushAgentStep(steps, step) {
  if (!steps || !step) return;
  steps.hidden = false;
  if (step.status === 'running') {
    const row = document.createElement('div'); row.className = 'agent-step'; row.dataset.tool = step.tool || '';
    row.innerHTML = `<i></i>${esc(step.label || '调用工具')} · 执行中`;
    steps.appendChild(row);
  } else {
    const running = [...steps.querySelectorAll('.agent-step:not(.done)')];
    const row = [...running].reverse().find((n) => n.dataset.tool === step.tool) || running[running.length - 1];
    if (!row) return;
    row.className = 'agent-step done';
    row.innerHTML = `<i></i>${esc(step.label || '工具完成')}${step.summary ? ' · ' + esc(String(step.summary).slice(0, 46)) : ''}`;
  }
  $('#chatLog').scrollTop = 1e9;
}
function renderAgentActions(body, actions) {
  if (!body || !Array.isArray(actions) || !actions.length) return;
  const wrap = document.createElement('div'); wrap.className = 'agent-actions';
  actions.forEach((a) => {
    if (!a || !a.label) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'agent-act'; b.textContent = a.label;
    b.onclick = () => runAgentAction(a, b);
    wrap.appendChild(b);
  });
  if (wrap.children.length) { body.appendChild(wrap); $('#chatLog').scrollTop = 1e9; }
}
function runAgentAction(a, btn) {
  if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1200); }
  if (a.type === 'open_view' && a.view) { go(a.view); toast(`已打开「${VIEW_LABELS[a.view] || a.view}」`); return; }
  if (a.type === 'start_focus') { go('focus'); toast(`建议专注 ${a.minutes || 25} 分钟，点「开始」即可`); return; }
  if (a.type === 'add_task') { addSuggestedTask(a); return; }
  toast(a.label || '已执行');
}
function addSuggestedTask(a) {
  const title = String(a.title || a.label || '').trim().slice(0, 90);
  if (!title) return;
  const rec = S.plans[S.plans.length - 1];
  if (!rec) { go('plan'); toast('还没有航线，先生成一条 12 周航线'); return; }
  const phase = rec.plan.phases.find((p) => p.tasks.length < 6) || rec.plan.phases[0];
  if (phase.tasks.includes(title)) { go('tasks'); toast('该任务已在打卡清单中'); return; }
  phase.tasks.push(title);
  save(); paintHome(); go('tasks');
  toast('已加入打卡清单：' + title.slice(0, 20));
}
function paintChips() { $('#qChips').innerHTML = QUICK_ASKS.map((q) => `<button>${esc(q)}</button>`).join(''); $$('#qChips button').forEach((b) => b.onclick = () => { $('#chatInput').value = b.textContent; sendChat(); }); }
paintChips();
if (!S.chats.length) bubble('ai', mdLite('嗨，我是桂小星，你的学业生涯导航精灵。\n保研、就业、考公、出国、竞赛、学习方法——随便问，我边想边说。'));
else S.chats.slice(-20).forEach((m) => bubble(m.role, mdLite(m.content)));
let chatting = false;
async function sendChat() {
  const input = $('#chatInput'); const q = input.value.trim(); if (!q || chatting) return;
  input.value = ''; chatting = true; $('#chatSend').disabled = true;
  bubble('me', esc(q)); S.chats.push({ role: 'user', content: q });
  const ai = bubble('ai', '<span class="typing"><i></i><i></i><i></i></span>');
  const aiBody = $('.ai-body', ai); const steps = createAgentTrace(ai);
  const bub = $('.bub', ai); let acc = '';
  const push = (d) => { acc += d; bub.innerHTML = mdLite(acc); $('#chatLog').scrollTop = 1e9; };
  const onEvent = (ev) => {
    if (ev.step) pushAgentStep(steps, ev.step);
    if (ev.actions) renderAgentActions(aiBody, ev.actions);
  };
  const msgs = [...S.chats.slice(-12).map((m) => ({ role: m.role === 'me' ? 'user' : m.role, content: m.content }))];
  msgs[msgs.length - 1] = { role: 'user', content: q };
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 90000);
await stream(msgs, push, ctl.signal, onEvent); clearTimeout(to);
    if (!acc) throw new Error('empty');
  } catch {
    acc = ''; bub.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    await typewrite(localAdvisor(q), push);
  }
  S.chats.push({ role: 'assistant', content: acc }); if (S.chats.length > 80) S.chats = S.chats.slice(-80); save();
  chatting = false; $('#chatSend').disabled = false;
}
$('#chatSend').onclick = sendChat;
$('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
function askAdvisor(q) { go('chat'); $('#chatInput').value = q; sendChat(); }

/* ---------- 规划 ---------- */
function normalizePlan(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const analysis = Array.isArray(p.analysis) ? p.analysis.map((a) => (typeof a === 'string' ? a : `${a.title || ''}：${a.content || ''}`)).join('\n') : String(p.analysis || '');
  const priorities = (Array.isArray(p.priorities) ? p.priorities : []).map((x) => typeof x === 'string' ? { name: x, reason: '', action: '', weeklyHours: 0 } : { name: String(x.name || '重点'), reason: String(x.reason || ''), action: String(x.action || ''), weeklyHours: Number(x.weeklyHours) || 0 });
  const phases = (Array.isArray(p.phases) ? p.phases : []).slice(0, 4).map((x, i) => ({ weeks: String(x.weeks || `第${i * 4 + 1}-${i * 4 + 4}周`), focus: String(x.focus || '阶段推进'), tasks: (Array.isArray(x.tasks) ? x.tasks : []).map(String).slice(0, 6) }));
  let wt = p.weekly_template;
  if (typeof wt === 'string') wt = { ...WEEK_TEMPLATE, monday: wt };
  if (!wt || typeof wt !== 'object') wt = WEEK_TEMPLATE;
  const risks = (Array.isArray(p.risks) ? p.risks : []).map(String);
  return { analysis, priorities, phases, weekly_template: wt, risks };
}
function usablePlan(plan) {
  return plan.priorities.length > 0 && plan.phases.length >= 3 && plan.phases.every((phase) => phase.tasks.length > 0);
}
function normalizedCourses() {
  const raw = $('#fCourses').value.trim();
  const extracted = extractCourses(raw);
  return { raw, courses: extracted.length ? extracted.join('、') : raw, count: extracted.length };
}
$('#courseExtract').onclick = () => {
  const result = normalizedCourses();
  if (!result.raw) { toast('请先粘贴培养方案或课表文本'); return; }
  if (!result.count) { toast('暂未识别出课程名，请按一行一门课程粘贴或手动修改'); return; }
  $('#fCourses').value = result.courses;
  toast(`已提取 ${result.count} 门课程，请核对后使用`);
};
function localPlanResult(profile) {
  return { plan: generatePlan(profile), meta: { engine: 'rule', fallback: true, message: 'AI 暂不可用，已用本地规则生成' } };
}
const SAMPLE = { courses: '高等数学、C语言程序设计、大学英语、工程热力学', goal: '期末高数90+、通过英语四级、C语言指针彻底搞懂', grade: '大一', hours: 15, weak: '指针理解困难；周三下午有实验课；英语阅读偏弱' };
$('#planSample').onclick = () => { $('#fCourses').value = SAMPLE.courses; $('#fGoal').value = SAMPLE.goal; $('#fGrade').value = SAMPLE.grade; $('#fHours').value = SAMPLE.hours; $('#fWeak').value = SAMPLE.weak; toast('示例已填入，直接生成'); };
let planning = false;
$('#planGo').onclick = async () => {
  const courses = normalizedCourses().courses, goal = $('#fGoal').value.trim();
  if (!courses || !goal) { toast('课程和目标方向必填哦'); return; }
  if (planning) return; planning = true; $('#planGo').disabled = true;
  const profile = { courses, goal, grade: $('#fGrade').value, weeklyHours: Number($('#fHours').value) || 12, performance: $('#fWeak').value.trim() };
  const box = $('#planResult');
  box.innerHTML = `<div class="card pad rv in" style="margin-top:20px"><span class="klabel">GENERATING</span><h2 class="sec" style="font-size:20px">桂小星正在排航线…</h2><div class="prog">${['解析课程', '匹配目标', '编排12周', '生成任务'].map((s, i) => `<div class="st" data-i="${i}">${s}</div>`).join('')}</div><p class="muted" style="font-size:13px">大模型直连通常 5-20 秒；超时或断网自动切换本地规则引擎。</p></div>`;
  const sts = $$('.prog .st', box); let si = 0;
  const stage = setInterval(() => { if (si < sts.length) { sts[si].classList.add('on'); if (si > 0) sts[si - 1].classList.add('done'); si++; } }, 2600);
  let result;
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 70000);
    const res = await fetch('api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile }), signal: ctl.signal });
    clearTimeout(to);
    if (!res.ok) throw new Error('bad response');
    result = await res.json();
    if (!result?.plan) throw new Error('bad');
  } catch { result = null; }
  clearInterval(stage); sts.forEach((s) => s.classList.add('done', 'on'));
  if (!result) { toast('AI 暂不可用，已用本地规则生成'); result = localPlanResult(profile); }
  let plan = normalizePlan(result.plan);
  if (!usablePlan(plan) && result.meta?.engine !== 'rule') {
    toast('AI 返回内容不完整，已用本地规则生成');
    result = localPlanResult(profile);
    plan = normalizePlan(result.plan);
  }
  if (!usablePlan(plan)) { box.innerHTML = ''; planning = false; $('#planGo').disabled = false; toast('生成失败，请重试'); return; }
  const rec = { id: uid(), profile, plan, meta: result.meta || { engine: 'rule' }, created: today() };
  S.plans.unshift(rec); if (S.plans.length > 12) S.plans.pop(); save();
  renderPlan(rec); paintPlanList(); planning = false; $('#planGo').disabled = false;
  confetti(90); toast('航线已生成并保存');
};
function ringSvg(pct, size = 52, stroke = 6, color = 'url(#rg1)') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg class="hrs" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="rg1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2dd4bf"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--line)" stroke-width="${stroke}" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function renderPlan(rec) {
  const p = rec.plan; const totalH = p.priorities.reduce((a, b) => a + (b.weeklyHours || 0), 0) || 1;
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const dn = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  $('#planResult').innerHTML = `
  <div class="card pad rv in" style="margin-top:20px">
    <div class="spread noprint"><div><span class="klabel">FLIGHT PLAN · 12 WEEKS</span><h2 class="sec">${esc(rec.profile.goal).slice(0, 40)}</h2></div>
      <div class="row"><span class="tag ${rec.meta.engine === 'rule' ? 'a' : 't'}">${rec.meta.engine === 'rule' ? '本地规则引擎' : '大模型生成 · ' + (rec.meta.model || 'AI')}</span>
      <button class="btn ghost sm" id="planPrint">打印 / 保存 PDF</button><button class="btn sm" id="planToTasks">去打卡</button></div></div>
    ${p.analysis ? `<div class="bubble" style="margin:16px 0;white-space:pre-wrap">${esc(p.analysis)}</div>` : ''}
    <span class="klabel">PRIORITY</span><h2 class="sec" style="font-size:19px;margin-bottom:12px">优先课程与精力分配</h2>
    <div class="grid g3">${p.priorities.map((x) => `<div class="card pcard">${ringSvg(Math.min((x.weeklyHours || 0) / totalH, 1))}<h4>${esc(x.name)}</h4><p>${esc(x.reason)}</p><div class="act">${esc(x.action)}${x.weeklyHours ? ` · 每周${x.weeklyHours}h` : ''}</div></div>`).join('')}</div>
    <span class="klabel">TIMELINE</span><h2 class="sec" style="font-size:19px;margin:18px 0 4px">阶段航线</h2>
    <div class="tl">${p.phases.map((ph) => `<div class="ph"><div class="wk">${esc(ph.weeks)}</div><h4>${esc(ph.focus)}</h4>${ph.tasks.map((t) => `<div class="task">${esc(t)}</div>`).join('')}</div>`).join('')}</div>
    <span class="klabel">WEEKLY TEMPLATE</span><h2 class="sec" style="font-size:19px;margin:14px 0 12px">一周节奏模板</h2>
    <div class="weekgrid">${days.map((d, i) => `<div class="d"><b>${dn[i]}</b>${esc(p.weekly_template[d] || WEEK_TEMPLATE[d])}</div>`).join('')}</div>
    ${p.risks.length ? `<span class="klabel">RISKS</span><h2 class="sec" style="font-size:19px;margin:16px 0 10px">风险提醒</h2>${p.risks.map((r) => `<div class="risk">${esc(r)}</div>`).join('')}` : ''}
    <section class="plan-feedback noprint" id="planFeedback">
      <img class="mascot" src="assets/mascot-sm.png" alt="桂小星">
      <div class="feedback-main">
        <span class="klabel">KEEP IMPROVING</span>
        <h3>你觉得计划如何？是否还要继续调整？</h3>
        ${rec.satisfied ? `<div class="satisfied-state"><b>太好了，这份航线就正式启航了！</b><p>接下来按自己的节奏行动就好，也可以随时回来继续优化。</p></div>` : `<p>告诉桂小星哪里不合适，它会综合当前航线和你的新要求继续完善。</p>${rec.refinements?.length ? `<div class="revision-note">已根据 ${rec.refinements.length} 次反馈持续完善</div>` : ''}<textarea id="planFeedbackInput" rows="3" placeholder="例如：周三实验课太多，把高数练习移到周末；增加四级听力；减少每周总时长…"></textarea><div class="feedback-actions"><button class="btn" id="planRefine">让桂小星继续完善</button><button class="btn ghost" id="planSatisfied">我很满意</button></div><div id="planFeedbackStatus" aria-live="polite"></div>`}
      </div>
    </section>
  </div>`;
  $('#planPrint').onclick = () => window.print();
  $('#planToTasks').onclick = () => { $('#taskPlanSel').value = rec.id; go('tasks'); };
  bindPlanFeedback(rec);
  watch();
}
function bindPlanFeedback(rec) {
  $('#planSatisfied')?.addEventListener('click', () => {
    rec.satisfied = true;
    save();
    renderPlan(rec);
    confetti(120);
    toast('已确认航线，接下来就按节奏行动吧');
  });
  const button = $('#planRefine');
  if (!button) return;
  button.onclick = async () => {
    const input = $('#planFeedbackInput');
    const status = $('#planFeedbackStatus');
    const feedback = input.value.trim();
    if (!feedback) { status.textContent = '先写下想调整的内容，桂小星才能继续完善。'; input.focus(); return; }
    button.disabled = true;
    input.disabled = true;
    $('#planSatisfied').disabled = true;
    status.textContent = '桂小星正在综合分析当前航线和你的新要求…';
    try {
      const response = await fetch('api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: rec.profile, previousPlan: rec.plan, feedback, engine: rec.meta.engine === 'rule' ? 'rule' : 'maas' })
      });
      if (!response.ok) throw new Error('refine failed');
      const result = await response.json();
      if (!result.plan) throw new Error('empty plan');
      const normalized = normalizePlan(result.plan);
      if (!usablePlan(normalized)) throw new Error('invalid plan');
      const current = S.plans.find((item) => item.id === rec.id);
      if (!current) throw new Error('plan not found');
      const completedTitles = new Set();
      current.plan.phases.forEach((phase, phaseIndex) => phase.tasks.forEach((task, taskIndex) => {
        if ((S.done[current.id] || []).includes(`${phaseIndex}:${taskIndex}`)) completedTitles.add(task);
      }));
      current.plan = normalized;
      current.meta = result.meta || current.meta;
      current.refinements = [...(current.refinements || []), { feedback, at: new Date().toISOString() }];
      current.satisfied = false;
      const completed = [];
      current.plan.phases.forEach((phase, phaseIndex) => phase.tasks.forEach((task, taskIndex) => {
        if (completedTitles.has(task)) completed.push(`${phaseIndex}:${taskIndex}`);
      }));
      S.done[current.id] = completed;
      save();
      renderPlan(current);
      paintPlanList();
      confetti(60);
      toast(result.meta?.message || '航线已根据反馈继续完善');
      document.querySelector('#planFeedback')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      status.textContent = '暂时无法完善航线，请稍后再试。';
      toast('调整失败，请稍后重试');
    } finally {
      button.disabled = false;
      input.disabled = false;
      $('#planSatisfied').disabled = false;
    }
  };
}
function paintPlanList() {
  $('#planList').innerHTML = S.plans.length ? S.plans.map((r) => `<div class="taskline"><div class="tt"><b style="font-size:13.5px">${esc(r.profile.goal).slice(0, 26)}</b><div class="dim" style="font-size:11.5px">${r.created} · ${r.meta.engine === 'rule' ? '规则' : 'AI'} · ${r.plan.phases.reduce((a, p) => a + p.tasks.length, 0)}任务</div></div><button class="btn ghost sm" data-load="${r.id}">打开</button><button class="iconbtn" data-del="${r.id}" title="删除">×</button></div>`).join('') : '<p class="muted" style="font-size:13.5px">还没有规划，左侧生成第一条航线。</p>';
  $$('#planList [data-load]').forEach((b) => b.onclick = () => { const r = S.plans.find((x) => x.id === b.dataset.load); if (r) renderPlan(r); });
  $$('#planList [data-del]').forEach((b) => b.onclick = () => { S.plans = S.plans.filter((x) => x.id !== b.dataset.del); delete S.done[b.dataset.del]; save(); paintPlanList(); toast('已删除'); });
  const sel = $('#taskPlanSel'); const cur = sel.value;
  sel.innerHTML = '<option value="all">全部航线</option>' + S.plans.map((r) => `<option value="${r.id}">${esc(r.profile.goal).slice(0, 20)}</option>`).join('');
  if (cur && (cur === 'all' || S.plans.some((r) => r.id === cur))) sel.value = cur; else sel.value = 'all';
}
$('#taskPlanSel').onchange = paintTasks;

/* ---------- 打卡 ---------- */
function addXp(n) { S.xp = Math.max(0, S.xp + n); save(); }
function touchStreak() {
  const t = today(); if (S.lastCheck === t) return;
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  S.streak = S.lastCheck === y ? S.streak + 1 : 1; S.lastCheck = t; save();
}
/* 任务元数据层：预估时长/四象限/截止日，叠加在原有阶段字符串任务上，不动打卡数据 */
function phaseDue(rec, pi) {
  const m = /第(\d+)-(\d+)周/.exec(rec.plan.phases[pi]?.weeks || '');
  const endWeek = m ? Number(m[2]) : (pi + 1) * 4;
  return addDays(rec.created || today(), endWeek * 7 - 1);
}
const metaOf = (planId, tid) => (S.taskMeta[planId] || {})[tid] || {};
function allTasks() {
  const out = [];
  for (const rec of S.plans) {
    const done = new Set(S.done[rec.id] || []);
    rec.plan.phases.forEach((ph, pi) => ph.tasks.forEach((t, ti) => {
      const tid = `${pi}:${ti}`; const m = metaOf(rec.id, tid);
      out.push({
        id: `${rec.id}|${tid}`, planId: rec.id, tid, title: t, goalId: rec.id,
        dueDate: isValidIsoDate(m.due) ? m.due : phaseDue(rec, pi), estimatedMinutes: Number(m.est) || 45,
        quadrant: m.q || '重要不紧急', done: done.has(tid)
      });
    }));
  }
  return out;
}
const dataView = () => ({ goals: S.plans.map((r) => ({ id: r.id, title: r.profile.goal })), tasks: allTasks(), focusSessions: S.focus.sessions });
function selectedTasks() { const v = $('#taskPlanSel').value; const all = allTasks(); return v === 'all' ? all : all.filter((t) => t.planId === v); }
function toggleTask(planId, tid) {
  const set = new Set(S.done[planId] || []);
  if (set.has(tid)) { set.delete(tid); addXp(-10); }
  else {
    set.add(tid); addXp(10); touchStreak(); confetti(70);
    if (S.xp % 100 === 0) { confetti(180); toast(`升级！Lv.${Math.floor(S.xp / 100) + 1}`); } else toast('+10 XP');
  }
  S.done[planId] = [...set]; save(); paintTasks();
}
function openTaskEdit(t) {
  modal(`<span class="klabel">TASK META</span><h2 class="sec" style="font-size:19px;margin:6px 0 12px">${esc(t.title).slice(0, 30)}</h2>
  <div class="setform">
    <div class="field"><label>预估时长（分钟）</label><input id="teEst" type="number" min="5" max="600" step="5" value="${t.estimatedMinutes}"></div>
    <div class="field"><label>四象限</label><select id="teQ">${QUADRANTS.map((q) => `<option ${q === t.quadrant ? 'selected' : ''}>${q}</option>`).join('')}</select></div>
    <div class="field"><label>截止日期</label><input id="teDue" type="date" value="${t.dueDate}"></div>
  </div>
  <div class="row" style="margin-top:14px"><button class="btn sm" id="teSave">保存</button><button class="btn ghost sm" id="teCancel">取消</button></div>
  <p class="muted" style="font-size:12.5px;margin-top:10px">预估时长进入时间分配环图与复盘「计划vs实际」；截止日决定逾期红标。</p>`);
  $('#teCancel').onclick = () => $('#modal').classList.remove('on');
  $('#teSave').onclick = () => {
    const est = Math.min(600, Math.max(5, Math.trunc(Number($('#teEst').value) || 45)));
    const rawDue = $('#teDue').value;
    const due = isValidIsoDate(rawDue) ? rawDue : t.dueDate;
    if (rawDue && !isValidIsoDate(rawDue)) toast('日期格式无效，已保留原截止日');
    S.taskMeta[t.planId] = S.taskMeta[t.planId] || {};
    S.taskMeta[t.planId][t.tid] = { est, q: $('#teQ').value, due };
    save(); $('#modal').classList.remove('on'); paintTasks(); toast('任务已更新');
  };
}
const odBadge = (t) => (!t.done && t.dueDate < today()) ? `<span class="od">逾期${diffDays(t.dueDate, today())}天</span>` : '';
function taskLineHtml(t, showPlan) {
  const plan = S.plans.find((r) => r.id === t.planId);
  return `<div class="taskline ${t.done ? 'done' : ''}" data-plan="${t.planId}" data-t="${t.tid}"><button class="ck">✓</button><span class="tt">${esc(t.title)}${showPlan && plan ? `<span class="dim ptag">${esc(plan.profile.goal).slice(0, 10)}</span>` : ''}<span class="dim due">${t.dueDate} · 预估${t.estimatedMinutes}分</span>${odBadge(t)}</span><span class="xp">+10 XP</span><button class="iconbtn edit" data-edit="${t.id}" title="编辑时长/象限/截止">✎</button></div>`;
}
function bindTaskLines(root) {
  $$('.taskline', root).forEach((line) => {
    line.onclick = (e) => { if (e.target.closest('[data-edit]')) return; toggleTask(line.dataset.plan, line.dataset.t); };
  });
  $$('[data-edit]', root).forEach((b) => b.onclick = (e) => { e.stopPropagation(); const t = allTasks().find((x) => x.id === b.dataset.edit); if (t) openTaskEdit(t); });
}
let taskViewMode = 'phase';
let allocWeek = mondayOf(today());
const PIE_COLORS = ['#2dd4bf', '#8b5cf6', '#fbbf24', '#fb7185', '#38bdf8', '#a3e635', '#f472b6', '#64748b'];
function paintAlloc() {
  const dv = dataView();
  const res = allocateMinutes({ tasks: dv.tasks, weekStart: allocWeek, dailyBufferMinutes: S.settings.buffer, goalTitles: Object.fromEntries(dv.goals.map((g) => [g.id, g.title])) });
  const slices = normalizePercent(buildPieSlices(res));
  const R = 62, C = 2 * Math.PI * R; let acc = 0;
  const segs = slices.map((s, i) => {
    const len = C * s.percent / 100;
    const color = isUnallocatedKey(s.key) ? 'var(--line2)' : PIE_COLORS[i % PIE_COLORS.length];
    const seg = `<circle cx="90" cy="90" r="${R}" stroke="${color}" stroke-width="26" fill="none" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 90 90)" data-seg="${s.key}" style="cursor:pointer"><title>${esc(s.label)} ${s.percent}%</title></circle>`;
    acc += len; return seg;
  }).join('');
  const rows = slices.map((s, i) => `<tr data-seg="${s.key}" style="cursor:pointer"><td><i class="dot" style="background:${isUnallocatedKey(s.key) ? 'var(--line2)' : PIE_COLORS[i % PIE_COLORS.length]}"></i>${esc(s.label).slice(0, 16)}</td><td>${(s.minutes / 60).toFixed(1)}</td><td>${s.percent}%</td></tr>`).join('');
  $('#allocCard').innerHTML = `<div class="card pad rv in">
    <div class="spread"><div><span class="klabel">TIME ALLOCATION</span><h2 class="sec" style="font-size:18px">本周时间分配</h2></div>
      <div class="row"><button class="btn ghost sm" data-w="-1">上一周</button><span class="tag t">${allocWeek} 起</span><button class="btn ghost sm" data-w="0">本周</button><button class="btn ghost sm" data-w="1">下一周</button></div></div>
    ${res.insufficientAllocatable ? '<p class="muted" style="margin-top:10px">留白设置过大，本周可支配时间为 0，请到设置调小「每日必要留白」。</p>' : `
    <div class="allocwrap">
      <svg width="180" height="180" viewBox="0 0 180 180">${segs}<text x="90" y="86" text-anchor="middle" class="dn1">已排 ${(res.scheduledMinutes / 60).toFixed(1)}h</text><text x="90" y="104" text-anchor="middle" class="dn2">可支配 ${(res.allocatableMinutes / 60).toFixed(1)}h</text></svg>
      <table class="legend"><thead><tr><th>扇区</th><th>小时</th><th>百分比</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="muted">本周暂无带预估时长的任务</td></tr>'}</tbody></table>
    </div>
    ${res.overcrowded ? `<div class="risk" style="margin-top:10px">已排 ${(res.scheduledMinutes / 60).toFixed(1)}h 超过可支配 ${(res.allocatableMinutes / 60).toFixed(1)}h：砍任务或调小留白，否则环图不再显示未分配扇区。</div>` : ''}
    <p class="muted" style="font-size:12.5px;margin-top:10px">每扇区百分比合计恒为 100%；可支配 = 周 10080 分钟 − 每日留白×7；点扇区跳转对应航线任务。</p>`}
  </div>`;
  $$('#allocCard [data-w]').forEach((b) => b.onclick = () => { allocWeek = Number(b.dataset.w) === 0 ? mondayOf(today()) : addDays(allocWeek, Number(b.dataset.w) * 7); paintAlloc(); });
  $$('#allocCard [data-seg]').forEach((n) => n.onclick = () => {
    const key = n.dataset.seg;
    if (isUnallocatedKey(key)) { toast('未分配＝可支配−已排；给任务设预估时长即可填充'); return; }
    $('#taskPlanSel').value = key; paintTasks();
  });
}
function paintTasks() {
  const lvl = Math.floor(S.xp / 100) + 1, pct = (S.xp % 100) / 100;
  $('#energyCard').innerHTML = `
    <div class="ring"><svg width="132" height="132"><circle cx="66" cy="66" r="56" stroke="var(--line)" stroke-width="9" fill="none"/><circle cx="66" cy="66" r="56" stroke="url(#eg)" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="${2 * Math.PI * 56}" stroke-dashoffset="${2 * Math.PI * 56 * (1 - pct)}" transform="rotate(-90 66 66)"/><defs><linearGradient id="eg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fbbf24"/><stop offset="1" stop-color="#fb7185"/></linearGradient></defs></svg><div class="val"><div><b>Lv.${lvl}</b><span>${S.xp % 100}/100 XP</span></div></div></div>
    <div><h2 class="sec" style="font-size:20px">连击 ${S.streak} 天 · 总能量 ${S.xp} XP</h2><p class="muted" style="font-size:13.5px">每完成一个任务 +10 XP，每 100 XP 升一级；取消勾选会扣回，防刷分。今天打卡即续连击。</p></div>
    <div class="bubble" style="max-width:260px">${S.streak >= 3 ? '连击状态火热，桂小星为你骄傲！' : '完成第一个任务，点燃今天的连击。'}</div>`;
  paintAlloc();
  $('#taskViewToggle').innerHTML = `<button data-m="phase" class="${taskViewMode === 'phase' ? 'on' : ''}">阶段视图</button><button data-m="quad" class="${taskViewMode === 'quad' ? 'on' : ''}">四象限</button>`;
  $$('#taskViewToggle button').forEach((b) => b.onclick = () => { taskViewMode = b.dataset.m; paintTasks(); });
  if (!S.plans.length) { $('#taskList').innerHTML = '<div class="card pad muted">先去「智能规划」生成一条航线，任务会自动出现在这里。</div>'; return; }
  const tasks = selectedTasks();
  if (taskViewMode === 'quad') {
    $('#taskList').innerHTML = QUADRANTS.map((q, qi) => {
      const group = tasks.filter((t) => t.quadrant === q);
      return `<div class="card pad rv in quad q${qi}" style="margin-bottom:14px"><div class="spread"><h2 class="sec" style="font-size:17px">${q}</h2><span class="tag ${qi === 0 ? 'a' : 't'}">${group.length} 项</span></div>${group.length ? group.map((t) => taskLineHtml(t, $('#taskPlanSel').value === 'all')).join('') : '<p class="muted" style="font-size:13px">暂无任务</p>'}</div>`;
    }).join('');
  } else {
    const recs = $('#taskPlanSel').value === 'all' ? S.plans : S.plans.filter((r) => r.id === $('#taskPlanSel').value);
    $('#taskList').innerHTML = recs.map((rec) => `<div class="card pad rv in" style="margin-bottom:14px"><span class="klabel">${esc(rec.profile.goal).slice(0, 20)}</span>${rec.plan.phases.map((ph, pi) => `<h2 class="sec" style="font-size:16px;margin:10px 0 8px">${esc(ph.weeks)} · ${esc(ph.focus)}</h2>${ph.tasks.map((t, ti) => taskLineHtml(tasks.find((x) => x.planId === rec.id && x.tid === `${pi}:${ti}`) || { id: `${rec.id}|${pi}:${ti}`, planId: rec.id, tid: `${pi}:${ti}`, title: t, dueDate: phaseDue(rec, pi), estimatedMinutes: 45, done: (S.done[rec.id] || []).includes(`${pi}:${ti}`) }, false)).join('')}`).join('')}</div>`).join('');
  }
  bindTaskLines($('#taskList'));
  watch();
}

/* ---------- 复盘 ---------- */
let moodSel = MOODS[1];
let revRange = { type: 'week', anchor: today() };
const signedH = (min) => `${min > 0 ? '+' : ''}${(min / 60).toFixed(1)}`;
const signedP = (p) => p === null ? '上期无数据' : `${p > 0 ? '+' : ''}${Math.round(p)}%`;
function paintReviewStats() {
  const dv = dataView();
  const ctx = buildRangeContext(revRange.type, revRange.anchor);
  const m = rangeMetrics(ctx, dv);
  const prevCtx = { ...ctx, start: ctx.previous.start, end: ctx.previous.end, dayCount: rangeDayCount(ctx.previous) };
  const pm = rangeMetrics(prevCtx, dv);
  const pv = planVsActual(ctx, dv);
  const cmp = compareToPrevious(m.effectiveSeconds, pm.effectiveSeconds);
  const streak = streakDays(dv, today(), S.settings.dailyGoal);
  const trend = effectiveByDay(dv, addDays(today(), -6), today());
  const maxSec = Math.max(1, ...trend.map((d) => d.seconds));
  const bars = trend.map((d, i) => {
    const h = Math.round(d.seconds / maxSec * 64);
    const x = 14 + i * 46;
    return `<rect x="${x}" y="${78 - h}" width="26" height="${Math.max(h, 2)}" rx="4" fill="${d.seconds > 0 ? 'url(#tg)' : 'var(--line)'}"/><text x="${x + 13}" y="92" text-anchor="middle" class="tn">${d.day.slice(5)}</text><text x="${x + 13}" y="${74 - h}" text-anchor="middle" class="tv">${d.seconds ? Math.round(d.seconds / 60) : ''}</text>`;
  }).join('');
  const rate = m.taskCompletionRate.ratio;
  $('#reviewStats').innerHTML = `<div class="card pad rv in">
    <div class="spread wrapline"><div><span class="klabel">STATS</span><h2 class="sec" style="font-size:18px">专注与任务统计</h2></div>
      <div class="row wrapline">
        <div class="tabs" style="margin:0">${['day', 'week', 'month'].map((t) => `<button data-r="${t}" class="${revRange.type === t ? 'on' : ''}">${t === 'day' ? '按日' : t === 'week' ? '按周' : '按月'}</button>`).join('')}</div>
        <button class="btn ghost sm" data-nav="-1">上一期</button><span class="tag t">${formatRangeLabel(ctx)}</span><button class="btn ghost sm" data-nav="1">下一期</button><button class="btn ghost sm" data-nav="0">今天</button>
        <button class="btn sm" id="revCsv">导出复盘 CSV</button>
      </div></div>
    <div class="grid g5 kpis" style="margin-top:14px">
      <div class="card kpi"><span>总有效专注</span><b>${(m.effectiveSeconds / 3600).toFixed(1)} 小时</b><i>${Math.round(m.effectiveSeconds / 60)} 分钟 · 单轮≥5分钟才计入</i></div>
      <div class="card kpi"><span>中断次数</span><b>${m.interruptionCount} 次</b><i>放弃与中断都不计有效时长</i></div>
      <div class="card kpi"><span>日均有效专注</span><b>${m.dailyAvgMinutes.toFixed(0)} 分钟</b><i>按 ${ctx.dayCount} 天平均</i></div>
      <div class="card kpi"><span>连续达标</span><b>${streak === null ? '—' : streak + ' 天'}</b><i>日目标 ${S.settings.dailyGoal} 分钟</i></div>
      <div class="card kpi"><span>任务完成率</span><b>${rate === null ? '暂无任务' : Math.round(rate * 100) + '%'}</b><i>${m.taskCompletionRate.numerator}/${m.taskCompletionRate.denominator} · 按截止日归属</i></div>
    </div>
    <div class="grid g2" style="margin-top:12px">
      <div class="card kpi wide"><span>计划 vs 实际偏差</span><b>${signedH(pv.deltaMinutes)} 小时（${pv.deltaPercent === null ? '无计划' : signedP(pv.deltaPercent)}）</b><i>计划 ${ (pv.plannedMinutes / 60).toFixed(1)}h · 实际 ${(pv.actualMinutes / 60).toFixed(1)}h</i></div>
      <div class="card kpi wide"><span>较上期增减</span><b>${signedH(cmp.deltaSeconds / 60)} 小时（${signedP(cmp.deltaPercent)}）</b><i>上期 ${(cmp.previousSeconds / 3600).toFixed(1)} 小时</i></div>
    </div>
    <div style="margin-top:14px"><span class="klabel">LAST 7 DAYS</span><svg viewBox="0 0 336 100" class="trend"><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2dd4bf"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>${bars}</svg></div>
  </div>`;
  $$('#reviewStats [data-r]').forEach((b) => b.onclick = () => { revRange.type = b.dataset.r; paintReviewStats(); });
  $$('#reviewStats [data-nav]').forEach((b) => b.onclick = () => {
    const n = Number(b.dataset.nav);
    if (n === 0) revRange.anchor = today();
    else if (revRange.type === 'day') revRange.anchor = addDays(revRange.anchor, n);
    else if (revRange.type === 'week') revRange.anchor = addDays(revRange.anchor, n * 7);
    else revRange.anchor = addMonths(revRange.anchor, n);
    paintReviewStats();
  });
  $('#revCsv').onclick = () => {
    const csv = buildReviewCsv(ctx, m, dv);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `星航复盘-${ctx.start}_${ctx.end}.csv`; a.click(); toast('CSV 已导出（Excel 直接打开不乱码）');
  };
}
function paintReview() {
  paintReviewStats();
  $('#moodRow').innerHTML = MOODS.map((m) => `<button class="${m === moodSel ? 'on' : ''}">${m}</button>`).join('');
  $$('#moodRow button').forEach((b) => b.onclick = () => { moodSel = b.textContent; paintReview(); });
  $('#reviewHist').innerHTML = S.reviews.length ? `<span class="klabel">HISTORY</span><h2 class="sec" style="font-size:19px;margin:6px 0 12px">复盘记录</h2>` + S.reviews.slice().reverse().map((r) => `<div class="card pad rv in" style="margin-bottom:12px"><div class="spread"><b style="font-size:14px">${r.date} · ${esc(r.mood)}</b></div><p class="muted" style="font-size:13.5px;white-space:pre-wrap;margin-top:6px">${esc(r.text)}</p>${r.ai ? `<div class="bubble" style="margin-top:10px;white-space:pre-wrap">${esc(r.ai).slice(0, 400)}</div>` : ''}</div>`).join('') : '';
  watch();
}
$('#reviewSave').onclick = () => {
  const text = $('#reviewText').value.trim(); if (!text) { toast('写一点本周的得失吧'); return; }
  S.reviews.push({ date: today(), mood: moodSel, text, ai: '' }); if (S.reviews.length > 30) S.reviews.shift(); save();
  $('#reviewText').value = ''; paintReview(); toast('复盘已保存'); confetti(50);
};
$('#reviewAi').onclick = async () => {
  const last = S.reviews[S.reviews.length - 1]; const text = $('#reviewText').value.trim() || last?.text;
  if (!text) { toast('先保存或填写复盘内容'); return; }
  const box = $('#reviewAiBox'); box.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; let acc = '';
  const push = (d) => { acc += d; box.innerHTML = mdLite(acc); };
  const msgs = [{ role: 'user', content: `我是桂电学生，本周复盘如下（状态：${moodSel}）：${text}\n请用不超过200字给出下周的3条具体调整建议，语气温和鼓励。` }];
  try { const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 60000); await stream(msgs, push, ctl.signal); clearTimeout(to); if (!acc) throw 0; }
  catch { acc = ''; await typewrite('**下周调整建议**\n- 把最弱的一门课放在每天精力最好的第一块时间。\n- 任务量砍到「能完成」为止，先保连击再保强度。\n- 周日留30分钟复盘，只问三个问题：完成了什么、卡在哪、下周改哪一件。', push); }
  if (last && !$('#reviewText').value.trim()) { last.ai = acc; save(); paintReview(); }
};

/* ---------- 竞赛指南 ---------- */
const CG_CATEGORY_OPTIONS = ['全部', '竞赛', '证书', '考试', '其他'];
const CG_CATEGORIES = ['竞赛', '证书', '考试', '其他'];
const CG_LEVELS = ['国家级', '国际级', '省部级', '校级'];
const CG_LEVEL_FALLBACK = '级别待定';
const CG_LINK_GROUPS = [
  { key: 'official', label: '官网 / 官方通知', kind: 'single' },
  { key: 'signup', label: '报名 / 通知', kind: 'single' },
  { key: 'pkg', label: '竞赛资料', kind: 'list' },
  { key: 'tutorial', label: '备赛教程与搜索', kind: 'list' }
];
const CG_MAX_LINKS = 8;
const CG_MAX_SEARCH = 50;
const CG_MAX_HREF = 2048;
const CG_MAX_NAME = 40;
const CG_MAX_DESC = 120;
const CG_ASK_LABEL = '问问桂小星：怎么备赛';
const CG_ASK_MAX = 200;
const CG_ASK_PROMPT = (name) => `我想参加「${name}」，请给我一套备赛计划：关键时间节点、资料与教程取舍、每周投入时长和阶段目标。`;
const CG_DEGRADE = {
  official: '官网信息待补充',
  signup: '报名通知以官网公告为准',
  pkg: '暂无竞赛资料',
  tutorial: '暂无推荐教程',
  all: '该赛事暂无线上资料，请以官方通知为准',
  empty: '竞赛信息准备中',
  noResult: '没有符合条件的竞赛，试试清除筛选'
};
const cgState = { category: '全部', query: '', dialogIndex: null, dialogTrigger: null, scrollY: 0, inertNodes: [] };
const cgWarned = new Set();
let cgGuideEntries = [];
let cgBound = false;
function cgWarn(msg) {
  const text = `[竞赛指南] ${msg}`;
  if (cgWarned.has(text)) return;
  cgWarned.add(text);
  console.warn(text);
}
function cgEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function safeText(value, maxLen = CG_MAX_DESC) {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  return maxLen > 0 && s.length > maxLen ? s.slice(0, maxLen) : s;
}
function sanitizeAskName(raw) {
  const name = safeText(raw, CG_MAX_NAME).replace(/\s+/g, ' ');
  if (!name) { cgWarn('备赛提问缺少竞赛名，已使用兜底名称'); return '未命名赛事'; }
  return name;
}
function buildAdvisorPrompt(name) {
  let safeName = sanitizeAskName(name);
  let prompt = CG_ASK_PROMPT(safeName);
  while (prompt.length > CG_ASK_MAX && safeName.length > 1) {
    safeName = safeName.slice(0, -1);
    prompt = CG_ASK_PROMPT(safeName);
  }
  return prompt.length > CG_ASK_MAX ? prompt.slice(0, CG_ASK_MAX) : prompt;
}
function safeHref(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw === '#' || raw.length > CG_MAX_HREF) return null;
  if (raw.startsWith('//') || raw.startsWith('/') || raw.startsWith('./') || raw.startsWith('../')) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch { return null; }
}
function normalizeLink(raw, listName, entryName) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const label = safeText(raw.label, CG_MAX_NAME);
  const url = safeHref(raw.url);
  if (!label || !url) { cgWarn(`${entryName} 的${listName}链接非法，已跳过`); return null; }
  return { label, url };
}
function normalizeList(raw, listName, entryName) {
  if (!Array.isArray(raw)) {
    if (raw !== undefined && raw !== null) cgWarn(`${entryName} 的${listName}不是数组，已忽略`);
    return [];
  }
  const out = [];
  for (const item of raw) {
    if (out.length >= CG_MAX_LINKS) { cgWarn(`${entryName} 的${listName}超过 ${CG_MAX_LINKS} 条，已截断`); break; }
    const link = normalizeLink(item, listName, entryName);
    if (link) out.push(link);
  }
  return out;
}
function normalizeCategory(raw, entryName) {
  const v = safeText(raw, 20);
  if (!v) return '其他';
  if (CG_CATEGORIES.includes(v)) return v;
  cgWarn(`${entryName} 分类非法（${v}），已归入其他`);
  return '其他';
}
function normalizeLevel(raw, entryName) {
  const v = safeText(raw, 20);
  if (!v) return CG_LEVEL_FALLBACK;
  if (CG_LEVELS.includes(v)) return v;
  cgWarn(`${entryName} 级别非法（${v}），已标记级别待定`);
  return CG_LEVEL_FALLBACK;
}
function normalizeEntry(raw, index) {
  const fallback = {
    index, mo: '时间待定', name: '未命名赛事', category: '其他', level: CG_LEVEL_FALLBACK, desc: '',
    official: null, signup: null, pkg: [], tutorial: [],
    counts: { official: 0, signup: 0, pkg: 0, tutorial: 0 }, searchText: ''
  };
  try {
    const item = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const name = safeText(item.name, CG_MAX_NAME) || '未命名赛事';
    const mo = safeText(item.mo, 20) || '时间待定';
    if (!safeText(item.name, CG_MAX_NAME)) cgWarn(`第 ${index + 1} 条名称缺失，已兜底`);
    const category = normalizeCategory(item.category, name);
    const level = normalizeLevel(item.level, name);
    const desc = safeText(item.desc, CG_MAX_DESC);
    const official = safeHref(item.official);
    const signup = safeHref(item.signup);
    const pkg = normalizeList(item.pkg, '竞赛资料', name);
    const tutorial = normalizeList(item.tutorial, '教程', name);
    const searchText = [name, desc, category, level, ...pkg.map((l) => l.label), ...tutorial.map((l) => l.label)].join('\n').toLowerCase();
    return {
      index, mo, name, category, level, desc, official, signup, pkg, tutorial,
      counts: { official: official ? 1 : 0, signup: signup ? 1 : 0, pkg: pkg.length, tutorial: tutorial.length },
      searchText
    };
  } catch (error) {
    cgWarn(`第 ${index + 1} 条数据解析失败：${error.message}`);
    return fallback;
  }
}
function matchesQuery(entry, query) {
  const q = safeText(typeof query === 'string' ? query : '', CG_MAX_SEARCH).toLowerCase();
  return !q || entry.searchText.includes(q);
}
function filterEntries(entries, state) {
  return entries.filter((entry) => (state.category === '全部' || entry.category === state.category) && matchesQuery(entry, state.query));
}
function cgSummaryText(entry) {
  return `官网${entry.counts.official ? '可用' : '暂无'}、报名${entry.counts.signup ? '可用' : '暂无'}、资料${entry.counts.pkg ? entry.counts.pkg + '条' : '暂无'}、教程${entry.counts.tutorial ? entry.counts.tutorial + '条' : '暂无'}`;
}
function buildCard(entry) {
  const li = cgEl('li', 'cg-card');
  li.dataset.cgIndex = String(entry.index);
  const head = cgEl('div', 'cg-head');
  head.appendChild(cgEl('span', 'cg-mo', entry.mo));
  const tags = cgEl('span', 'cg-tags');
  tags.appendChild(cgEl('span', 'cg-tag', entry.category));
  tags.appendChild(cgEl('span', 'cg-tag cg-tag-level', entry.level));
  head.appendChild(tags);
  li.appendChild(head);
  li.appendChild(cgEl('h3', 'cg-name', entry.name));
  if (entry.desc) li.appendChild(cgEl('p', 'cg-desc', entry.desc));
  const summary = cgEl('ul', 'cg-summary');
  summary.setAttribute('aria-label', `可用入口：${cgSummaryText(entry)}`);
  [['官网', entry.counts.official, false], ['报名', entry.counts.signup, false], ['资料', entry.counts.pkg, true], ['教程', entry.counts.tutorial, true]].forEach(([label, count, list]) => {
    const chip = cgEl('li', 'cg-chip' + (count ? '' : ' miss'), count ? (list ? `${label} ${count}` : label) : `${label} 暂无`);
    summary.appendChild(chip);
  });
  li.appendChild(summary);
  const printBox = cgEl('div', 'cg-print');
  printBox.setAttribute('aria-hidden', 'true');
  const lines = [];
  if (entry.official) lines.push(`官网：${entry.official}`);
    if (entry.signup && entry.signup !== entry.official) lines.push(`报名通知：${entry.signup}`);
  entry.pkg.forEach((l) => lines.push(`资料：${l.label} — ${l.url}`));
  entry.tutorial.forEach((l) => lines.push(`教程：${l.label} — ${l.url}`));
  printBox.textContent = lines.length ? lines.join('\n') : CG_DEGRADE.all;
  li.appendChild(printBox);
  const open = cgEl('button', 'cg-open', '查看详情');
  open.type = 'button';
  open.dataset.cgOpen = String(entry.index);
  open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('aria-label', `查看「${entry.name}」详情`);
  li.appendChild(open);
  return li;
}
function syncCategoryButtons() {
  $$('#cgCats [data-cg-cat]').forEach((b) => {
    const on = b.dataset.cgCat === cgState.category;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function renderGuide() {
  const grid = $('#cgGrid');
  if (!grid) return;
  const countEl = $('#cgCount');
  const condEl = $('#cgCond');
  grid.setAttribute('aria-busy', 'true');
  let entries = [];
  try {
    const source = Array.isArray(CALENDAR) ? CALENDAR : [];
    entries = source.map((raw, index) => normalizeEntry(raw, index));
    const visible = filterEntries(entries, cgState);
    const fragment = document.createDocumentFragment();
    if (!entries.length) {
      fragment.appendChild(cgEl('li', 'cg-empty', CG_DEGRADE.empty));
    } else if (!visible.length) {
      const empty = cgEl('li', 'cg-empty');
      empty.appendChild(cgEl('span', '', CG_DEGRADE.noResult + ' '));
      const clear = cgEl('button', 'cg-linkbtn', '清除筛选');
      clear.type = 'button';
      clear.dataset.cgClear = '';
      empty.appendChild(clear);
      fragment.appendChild(empty);
    } else {
      visible.forEach((entry) => fragment.appendChild(buildCard(entry)));
    }
    grid.replaceChildren(fragment);
    cgGuideEntries = entries;
    if (countEl) countEl.textContent = `当前显示 ${visible.length} / 共 ${entries.length} 条`;
    if (condEl) condEl.textContent = cgState.category === '全部' && !cgState.query.trim() ? '当前条件：无' : `当前条件：分类 ${cgState.category} · 搜索「${cgState.query.trim()}」`;
    const search = $('#cgSearch');
    if (search && search.value !== cgState.query) search.value = cgState.query;
    syncCategoryButtons();
  } catch (error) {
    cgWarn(`渲染失败：${error.message}`);
    cgGuideEntries = [];
    grid.replaceChildren(cgEl('li', 'cg-empty', CG_DEGRADE.empty));
    if (countEl) countEl.textContent = '当前显示 0 / 共 0 条';
    if (condEl) condEl.textContent = '当前条件：无';
  }
  grid.setAttribute('aria-busy', 'false');
}
function clearGuideFilters() {
  cgState.category = '全部';
  cgState.query = '';
  const input = $('#cgSearch');
  if (input) input.value = '';
  renderGuide();
  $('#cgSearch')?.focus({ preventScroll: true });
}
function buildLinkItem(entry, group, text, url) {
  const li = cgEl('li', 'cg-link-item');
  const a = cgEl('a', '', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.setAttribute('aria-label', `${entry.name} ${group.label}：${text}（在新窗口打开）`);
  const ext = cgEl('span', 'cg-ext', '↗');
  ext.setAttribute('aria-hidden', 'true');
  a.appendChild(ext);
  li.appendChild(a);
  return li;
}
function buildDialogContent(entry) {
  const title = $('#cgDialogTitle');
  const body = $('#cgDialogBody');
  if (!title || !body) return;
  title.textContent = entry.name;
  const fragment = document.createDocumentFragment();
  fragment.appendChild(cgEl('p', 'cg-dialog-meta', `${entry.mo} · ${entry.category} · ${entry.level}`));
  if (entry.desc) fragment.appendChild(cgEl('p', 'cg-dialog-desc', entry.desc));
  let total = 0;
  CG_LINK_GROUPS.forEach((group) => {
    if (group.key === 'signup' && entry.official && entry.official === entry.signup) return;
    const groupLabel = group.key === 'official' && entry.official === entry.signup ? '官网 / 报名通知' : group.label;
    const section = cgEl('section', 'cg-group');
    section.appendChild(cgEl('h3', 'cg-gtitle', groupLabel));
    const list = cgEl('ul', 'cg-links');
    if (group.kind === 'single') {
      const url = entry[group.key];
      if (url) { list.appendChild(buildLinkItem(entry, { ...group, label: groupLabel }, groupLabel, url)); total++; }
    } else {
      entry[group.key].forEach((link) => { list.appendChild(buildLinkItem(entry, group, link.label, link.url)); total++; });
    }
    if (list.childElementCount) section.appendChild(list);
    else section.appendChild(cgEl('p', 'cg-none', CG_DEGRADE[group.key]));
    fragment.appendChild(section);
  });
  if (!total) fragment.appendChild(cgEl('p', 'cg-none', CG_DEGRADE.all));
  const askBtn = document.createElement('button');
  askBtn.type = 'button';
  askBtn.className = 'cg-ask';
  askBtn.dataset.cgAsk = String(entry.index);
  askBtn.textContent = CG_ASK_LABEL;
  askBtn.setAttribute('aria-label', `${CG_ASK_LABEL}（${entry.name}）`);
  fragment.appendChild(askBtn);
  body.replaceChildren(fragment);
}
function applyGuideInert() {
  cgState.inertNodes = [];
  const dialog = $('#cgDialog');
  const guide = $('#cgGuide');
  const main = $('main');
  const view = guide?.closest('.view') || null;
  const add = (node) => {
    if (!(node instanceof HTMLElement) || node === dialog || node.contains(dialog) || cgState.inertNodes.includes(node)) return;
    if (!('inert' in node)) return;
    node.setAttribute('inert', '');
    cgState.inertNodes.push(node);
  };
  if (guide) [...guide.children].forEach(add);
  if (view) [...view.children].forEach(add);
  if (main) [...main.children].forEach(add);
  add(document.querySelector('body > header'));
  add(document.querySelector('body > footer'));
}
function removeGuideInert() {
  cgState.inertNodes.forEach((node) => node.removeAttribute('inert'));
  cgState.inertNodes = [];
}
function openGuideDialog(index, triggerEl) {
  if (!Number.isInteger(index) || index < 0 || index >= cgGuideEntries.length) return;
  try {
    const entry = cgGuideEntries[index];
    if (!entry) return;
    if (cgState.dialogIndex === null) cgState.scrollY = window.scrollY || 0;
    cgState.dialogIndex = index;
    cgState.dialogTrigger = triggerEl instanceof HTMLElement ? triggerEl : null;
    buildDialogContent(entry);
    const dialog = $('#cgDialog');
    if (!dialog) return;
    dialog.hidden = false;
    document.documentElement.classList.add('cg-lock');
    applyGuideInert();
    dialog.querySelector('[data-cg-close]')?.focus({ preventScroll: true });
  } catch (error) {
    cgWarn(`打开详情失败：${error.message}`);
    closeGuideDialog();
  }
}
function closeGuideDialog(restoreFocus = true) {
  if (cgState.dialogIndex === null) return;
  const trigger = cgState.dialogTrigger;
  const scrollY = cgState.scrollY;
  const dialog = $('#cgDialog');
  if (dialog) dialog.hidden = true;
  document.documentElement.classList.remove('cg-lock');
  removeGuideInert();
  cgState.dialogIndex = null;
  cgState.dialogTrigger = null;
  cgState.scrollY = 0;
  if (restoreFocus) {
    const fallback = trigger && document.contains(trigger) ? trigger : ($('#cgGrid [data-cg-open]') || $('#cgSearch'));
    fallback?.focus?.({ preventScroll: true });
  }
  window.scrollTo(0, scrollY);
}
function askAdvisorForEntry(btn) {
  let prompt = '';
  try {
    const idx = Number.isInteger(cgState.dialogIndex) ? cgState.dialogIndex : Number(btn?.dataset?.cgAsk);
    const entry = Number.isInteger(idx) && idx >= 0 ? cgGuideEntries[idx] : undefined;
    prompt = buildAdvisorPrompt(entry?.name);
    closeGuideDialog(false);
    askAdvisor(prompt);
  } catch (error) {
    cgWarn(`备赛提问失败：${error.message}`);
    try { closeGuideDialog(false); } catch { /* ignore */ }
    const input = $('#chatInput');
    if (input && !input.value) input.value = prompt;
  }
}
function trapGuideFocus(event) {
  const dialog = $('#cgDialog');
  if (!dialog || dialog.hidden) return;
  const focusables = $$('#cgDialog a[href], #cgDialog button:not([disabled]), #cgDialog input:not([disabled]), #cgDialog [tabindex]:not([tabindex="-1"])').filter((el) => el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  else if (!dialog.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
}
function initGuide() {
  if (cgBound) return;
  const cats = $('#cgCats');
  const guide = $('#cgGuide');
  if (!cats || !guide) { console.warn('[竞赛指南] 容器缺失，跳过初始化'); return; }
  cats.replaceChildren();
  CG_CATEGORY_OPTIONS.forEach((name) => {
    const button = cgEl('button', '', name);
    button.type = 'button';
    button.dataset.cgCat = name;
    cats.appendChild(button);
  });
  syncCategoryButtons();
  guide.addEventListener('click', (event) => {
    const catBtn = event.target.closest('[data-cg-cat]');
    if (catBtn) {
      const value = catBtn.dataset.cgCat;
      if (!CG_CATEGORY_OPTIONS.includes(value)) { cgWarn(`分类按钮值非法：${value}`); return; }
      cgState.category = value; renderGuide(); return;
    }
    if (event.target.closest('[data-cg-clear]')) { clearGuideFilters(); return; }
    if (event.target.closest('[data-cg-close]')) { closeGuideDialog(); return; }
    const mask = event.target.closest('[data-cg-mask]');
    if (mask) { if (event.target === mask) closeGuideDialog(); return; }
    const askBtn = event.target.closest('[data-cg-ask]');
    if (askBtn) { askAdvisorForEntry(askBtn); return; }
    const openBtn = event.target.closest('[data-cg-open]');
    if (openBtn) { openGuideDialog(Number(openBtn.dataset.cgOpen), openBtn); return; }
    const card = event.target.closest('.cg-card');
    if (card && !event.target.closest('button, a, input')) {
      const idx = Number(card.dataset.cgIndex);
      if (Number.isInteger(idx)) openGuideDialog(idx, card.querySelector('[data-cg-open]') || card);
    }
  });
  guide.addEventListener('input', (event) => {
    const input = event.target.closest('[data-cg-search]');
    if (!input) return;
    cgState.query = input.value.slice(0, CG_MAX_SEARCH);
    renderGuide();
  });
  document.addEventListener('keydown', (event) => {
    if (cgState.dialogIndex === null) return;
    if (event.key === 'Escape') { event.preventDefault(); closeGuideDialog(); return; }
    if (event.key === 'Tab') trapGuideFocus(event);
  });
  cgBound = true;
}

/* ---------- 路线图 / 探索 ---------- */
let roadDir = 'grad';
function paintRoad() {
  $('#roadTabs').innerHTML = DIRECTIONS.map((d) => `<button data-d="${d.id}" class="${d.id === roadDir ? 'on' : ''}">${d.name}</button>`).join('');
  $$('#roadTabs button').forEach((b) => b.onclick = () => { roadDir = b.dataset.d; paintRoad(); });
  $('#roadBody').innerHTML = ROADMAP[roadDir].map(([sn, th, items]) => `<div class="sem"><div class="sn">${sn}<small>${th}</small></div><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
  renderGuide();
  watch();
}
$('#roadAi').onclick = () => askAdvisor(`我想走「${DIRECTIONS.find((d) => d.id === roadDir).name}」航线，请结合桂电大一学生的实际，把四年路线细化到我本学期该做的5件事。`);
initGuide();
paintRoad();
function directionInterest(id) {
  return DIRECTION_INTERESTS.find((item) => item.id === id) || DIRECTION_INTERESTS[2];
}

function openDirectionExplorer(direction) {
  const saved = S.explore?.[direction.id] || {};
  const validSavedTopics = Array.isArray(saved.topics) ? saved.topics.filter((topic) => direction.topics[topic]) : [];
  const selected = new Set(validSavedTopics.length ? validSavedTopics : EXPLORE_TOPICS.slice(0, 3).map((topic) => topic.id));
  let interest = directionInterest(saved.interest).id;
  modal(`<div class="explore-dialog" style="--dc:${direction.color}">
    <div class="explore-head"><span class="explore-emblem">${direction.icon}</span><div><span class="klabel">DIRECTION DEEP DIVE</span><h2>${esc(direction.name)}</h2><p>${esc(direction.fit)}</p></div></div>
    <div class="explore-bars">${Object.entries(direction.bars).map(([label, value]) => `<div class="bar"><span>${esc(label)}</span><div class="tr"><i style="--w:${value}%"></i></div><span>${value}</span></div>`).join('')}</div>
    <div class="explore-section"><div><span class="klabel">WHAT MATTERS</span><h3>你最想了解哪些方面？</h3></div><small>可多选 · 已选 <b id="exploreCount">${selected.size}</b> 项</small></div>
    <div class="explore-topics" id="exploreTopics" role="group" aria-label="选择关注方向的具体方面">${EXPLORE_TOPICS.map((topic) => `<button type="button" class="explore-topic ${selected.has(topic.id) ? 'on' : ''}" data-topic="${topic.id}" aria-pressed="${selected.has(topic.id)}"><b>${esc(topic.label)}</b><span>${esc(topic.hint)}</span></button>`).join('')}</div>
    <div class="explore-topic-detail" id="exploreDetail" aria-live="polite"></div>
    <div class="explore-section"><div><span class="klabel">YOUR SIGNAL</span><h3>这个方向，你的兴趣是？</h3></div><small>单选 · 会随账号同步</small></div>
    <div class="explore-interests" id="exploreInterests" role="group" aria-label="选择对该方向的兴趣程度">${DIRECTION_INTERESTS.map((item) => `<button type="button" class="explore-interest ${item.id === interest ? 'on' : ''}" data-interest="${item.id}" aria-pressed="${item.id === interest}"><b>${esc(item.label)}</b><span>${esc(item.hint)}</span></button>`).join('')}</div>
    <div class="explore-actions"><p class="explore-error" id="exploreError" role="alert"></p><button type="button" class="btn ghost" id="exploreCancel">先不深聊</button><button type="button" class="btn" id="exploreSubmit">带着这些选择和顾问深聊</button></div>
  </div>`);

  const paintDetail = () => {
    const chosen = EXPLORE_TOPICS.filter((topic) => selected.has(topic.id));
    $('#exploreDetail').innerHTML = chosen.length
      ? chosen.map((topic) => `<div><b>${esc(topic.label)}</b><span>${esc(direction.topics[topic.id])}</span></div>`).join('')
      : '<div><span>至少选择一个关注点，才能生成更聚焦的顾问问题。</span></div>';
    $('#exploreCount').textContent = String(chosen.length);
  };
  const paintTopics = () => {
    $$('#exploreTopics [data-topic]').forEach((button) => {
      const active = selected.has(button.dataset.topic);
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    });
    paintDetail();
  };
  const paintInterests = () => {
    $$('#exploreInterests [data-interest]').forEach((button) => {
      const active = button.dataset.interest === interest;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    });
  };

  $$('#exploreTopics [data-topic]').forEach((button) => {
    button.onclick = () => {
      if (selected.has(button.dataset.topic)) selected.delete(button.dataset.topic);
      else selected.add(button.dataset.topic);
      $('#exploreError').textContent = '';
      paintTopics();
    };
  });
  $$('#exploreInterests [data-interest]').forEach((button) => {
    button.onclick = () => {
      interest = button.dataset.interest;
      paintInterests();
    };
  });
  $('#exploreCancel').onclick = closeModal;
  $('#exploreSubmit').onclick = () => {
    if (!selected.size) {
      $('#exploreError').textContent = '请至少选择一个想了解的方向。';
      return;
    }
    const chosenTopics = EXPLORE_TOPICS.filter((topic) => selected.has(topic.id));
    const chosenInterest = directionInterest(interest);
    S.explore[direction.id] = {
      interest: chosenInterest.id,
      topics: chosenTopics.map((topic) => topic.id),
      updatedAt: new Date().toISOString()
    };
    save();
    paintExplore();
    const focusText = chosenTopics.map((topic) => `${topic.label}（${direction.topics[topic.id]}）`).join('；');
    const prompt = `我想认真评估「${direction.name}」这个方向。我的兴趣程度是「${chosenInterest.label}」：${chosenInterest.hint}。请重点比较：${focusText}。请结合桂电学生的实际情况，给出：1. 这些维度的事实口径和需要核验的数据；2. 它与我的兴趣程度是否匹配；3. 本学期可以验证这个方向的 3 个具体动作；4. 最主要的风险和替代方向。不要虚构具体薪资、报录比或学校政策，无法确认的数据请明确说明。`;
    closeModal();
    askAdvisor(prompt);
  };
  paintDetail();
  paintInterests();
}

function paintExplore() {
  $('#dirGrid').innerHTML = DIRECTIONS.map((direction) => {
    const saved = S.explore?.[direction.id];
    const savedInterest = saved?.interest ? directionInterest(saved.interest) : null;
    const topicCount = Array.isArray(saved?.topics) ? saved.topics.length : 0;
    return `<div class="card dir rv" style="--dc:${direction.color}"><h3><span style="color:${direction.color}">${ICONS.explore}</span>${esc(direction.name)}</h3><div class="bars">${Object.entries(direction.bars).map(([label, value]) => `<div class="bar"><span>${esc(label)}</span><div class="tr"><i style="--w:${value}%"></i></div><span>${value}</span></div>`).join('')}</div><ul>${direction.pros.map((item) => `<li>${esc(item)}</li>`).join('')}${direction.cons.map((item) => `<li class="con">${esc(item)}</li>`).join('')}</ul><p class="dim" style="font-size:12.5px;margin-bottom:12px">适合：${esc(direction.fit)}</p><span class="dir-state">${savedInterest ? `${esc(savedInterest.label)} · ${topicCount} 项关注` : '可自定义关注点与兴趣'}</span><button class="btn ghost sm" data-explore="${direction.id}" style="margin-top:12px">${savedInterest ? '调整选择并深聊' : '选择关注点并深聊'}</button></div>`;
  }).join('');
  $$('#dirGrid [data-explore]').forEach((button) => {
    button.onclick = () => {
      const direction = DIRECTIONS.find((item) => item.id === button.dataset.explore);
      if (direction) openDirectionExplorer(direction);
    };
  });
  watch();
}
paintExplore();

/* ---------- 专注（时间戳快照引擎：刷新/合盖可恢复） ---------- */
const TITLE0 = document.title;
const CIRC = 615.75;
let focusMode = 'pomo', focusIv = null, tickN = 0;
const modeMinutes = () => focusMode === 'break' ? S.settings.breakMin : focusMode === '50' ? 50 : S.settings.pomoMin;
function notify(title, body) {
  if (S.settings.notify && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: 'assets/mascot-sm.png' }); return; } catch { /* fallthrough */ }
  }
  toast(body);
}
function paintFocusModes() {
  $$('.pomo .mode button').forEach((b) => {
    const m = b.dataset.m;
    b.textContent = m === 'pomo' ? `专注 ${S.settings.pomoMin}` : m === 'break' ? `休息 ${S.settings.breakMin}` : '深潜 50';
    b.classList.toggle('on', m === focusMode);
  });
}
function paintFocusTarget() {
  const sel = $('#focusTarget'); const cur = sel.value;
  sel.innerHTML = '<option value="">自由专注（不关联任务）</option>' + allTasks().filter((t) => !t.done).map((t) => `<option value="${t.id}">${esc(t.title).slice(0, 16)} · ${t.dueDate}</option>`).join('');
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}
function focusPaint() {
  const now = Date.now(); const s = S.focus.active;
  if (S.pomo.date !== today()) S.pomo = { date: today(), n: 0 };
  $('#pomoCount').textContent = `今日深潜 ${S.pomo.n} 轮`;
  $('#pomoAbandon').disabled = !s && S.focus.breakUntilMs <= now;
  if (s) {
    const left = remainingSeconds(s, now);
    const m = Math.floor(left / 60), sec = left % 60;
    $('#pomoTime').textContent = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    $('#pomoRing').style.strokeDashoffset = CIRC * (1 - left / (s.plannedMinutes * 60));
    $('#pomoState').textContent = s.pausedAtMs !== null ? '已暂停 · 刷新也不丢' : '深潜专注中';
    $('#pomoStart').textContent = s.pausedAtMs !== null ? '继续' : '暂停';
    document.title = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')} · 星航专注中`;
  } else if (S.focus.breakUntilMs > now) {
    const left = remainingBreakSeconds(S.focus.breakUntilMs, now);
    $('#pomoTime').textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    $('#pomoRing').style.strokeDashoffset = CIRC * (1 - left / Math.max(1, S.settings.breakMin * 60));
    $('#pomoState').textContent = '上浮休息中';
    $('#pomoStart').textContent = '跳过休息';
    document.title = `休息 ${Math.ceil(left / 60)} 分 · 星航`;
  } else {
    const total = modeMinutes() * 60;
    $('#pomoTime').textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:00`;
    $('#pomoRing').style.strokeDashoffset = 0;
    $('#pomoState').textContent = focusMode === 'break' ? '准备上浮' : '准备深潜';
    $('#pomoStart').textContent = '开始';
    document.title = TITLE0;
  }
}
function paintFocusHist() {
  const dv = dataView();
  const list = S.focus.sessions.slice(-8).reverse();
  $('#focusHist').innerHTML = `<span class="klabel">SESSIONS</span><h2 class="sec" style="font-size:18px;margin:6px 0 10px">最近专注会话</h2>` + (list.length ? `<table class="legend sess"><thead><tr><th>结束时间</th><th>实际时长</th><th>结果</th><th>关联对象</th></tr></thead><tbody>${list.map((s) => {
    const d = new Date(s.endedAt);
    const label = `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const cls = s.outcome === '完成' ? 'ok' : s.outcome === '放弃' ? 'no' : 'mid';
    return `<tr><td>${label}</td><td>${Math.round(s.actualSeconds / 60)} 分钟</td><td><span class="oc ${cls}">${s.outcome}</span></td><td>${esc(sessionTargetLabel(s, dv)).slice(0, 24)}</td></tr>`;
  }).join('')}</tbody></table><p class="muted" style="font-size:12.5px;margin-top:8px">计划与实际时长按开始时间归属自然日；跨零点会话全部计入开始日。放弃/中断不计有效专注。</p>` : '<p class="muted" style="font-size:13.5px">还没有会话记录，开始第一轮深潜吧。</p>');
}
function finalizeFocus(endedBy, reason) {
  const s = S.focus.active; if (!s) return;
  const now = Date.now();
  const outcome = endedBy === 'auto' ? '完成' : resolveOutcome({ snapshot: s, nowMs: now, endedBy });
  const fin = buildFinalSession(s, now, outcome);
  S.focus.sessions.push(fin); if (S.focus.sessions.length > 400) S.focus.sessions.shift();
  S.focus.active = null;
  if (outcome === '完成') {
    S.pomo.n++; addXp(5); confetti(120);
    S.focus.breakUntilMs = now + S.settings.breakMin * 60000;
    notify('深潜完成', `本轮 ${fin.plannedMinutes} 分钟已完成 +5 XP，上浮休息 ${S.settings.breakMin} 分钟`);
  } else if (outcome === '放弃') toast('已放弃本轮，不计有效专注');
  else toast(`本轮中断：${reason || '未完成规划时长'}，不计有效专注`);
  save(); focusPaint(); paintFocusHist();
}
function focusCheck() {
  const now = Date.now();
  const s = S.focus.active;
  if (s) {
    const d = restoreDecision(s, now);
    if (d.kind === 'finalizeComplete') { finalizeFocus('auto'); toast('离开期间本轮专注已完成，已补记'); return; }
    if (d.kind === 'interrupt') { finalizeFocus('anomaly', d.reason); return; }
    S.focus.active = tickSnapshot(s, now);
    if (remainingSeconds(S.focus.active, now) <= 0) { finalizeFocus('auto'); return; }
    if (++tickN % 10 === 0) save();
  } else if (S.focus.breakUntilMs > 0 && S.focus.breakUntilMs <= now) {
    S.focus.breakUntilMs = 0; save(); notify('休息结束', '上浮结束，继续出发');
  }
  focusPaint();
}
function focusIvStart() { if (!focusIv) focusIv = setInterval(focusCheck, 500); }
function focusIvStop() { clearInterval(focusIv); focusIv = null; }
$$('.pomo .mode button').forEach((b) => b.onclick = () => {
  if (S.focus.active) { toast('先结束当前专注再切换模式'); return; }
  focusMode = b.dataset.m; S.focus.breakUntilMs = 0; paintFocusModes(); focusPaint();
});
$('#pomoStart').onclick = () => {
  const now = Date.now(); const s = S.focus.active;
  if (s) {
    S.focus.active = s.pausedAtMs !== null ? resumeSnapshot(s, now) : pauseSnapshot(s, now);
    save(); focusPaint(); return;
  }
  if (S.focus.breakUntilMs > now) { S.focus.breakUntilMs = 0; save(); focusPaint(); return; }
  if (focusMode === 'break') {
    S.focus.breakUntilMs = now + S.settings.breakMin * 60000; save(); focusIvStart(); focusPaint(); toast('上浮休息开始'); return;
  }
  const tv = $('#focusTarget').value;
  const task = allTasks().find((t) => t.id === tv);
  S.focus.active = createSnapshot({ id: uid(), taskId: tv || null, goalId: task ? task.planId : null, plannedMinutes: modeMinutes(), nowMs: now });
  save(); focusIvStart(); focusPaint();
};
$('#pomoAbandon').onclick = () => {
  if (S.focus.active) finalizeFocus('abandon');
  else { S.focus.breakUntilMs = 0; save(); focusPaint(); }
};
$('#pomoReset').onclick = () => {
  if (S.focus.active) { finalizeFocus('abandon'); return; }
  S.focus.breakUntilMs = 0; save(); focusPaint();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { focusCheck(); save(); } });
addEventListener('pagehide', () => save());
function paintFocusAll() { paintFocusModes(); paintFocusTarget(); focusPaint(); paintFocusHist(); }
/* 启动恢复：刷新/合盖回来按快照决策继续或补记 */
(function bootFocus() {
  const s = S.focus.active;
  if (s) {
    const d = restoreDecision(s, Date.now());
    if (d.kind === 'finalizeComplete') { finalizeFocus('auto'); toast('离开期间本轮专注已完成，已补记'); }
    else if (d.kind === 'interrupt') finalizeFocus('anomaly', d.reason);
  }
  if (S.focus.active || S.focus.breakUntilMs > Date.now()) focusIvStart();
  focusPaint();
})();

/* ---------- 设置 / 数据 ---------- */
function closeModal() { $('#modal').classList.remove('on'); }
function modal(html) {
  $('#modalBox').innerHTML = `<button class="modal-close" type="button" aria-label="关闭">×</button>${html}`;
  $('#modal').classList.add('on');
  $('.modal-close').onclick = closeModal;
}
$('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
$('#setBtn').onclick = () => {
  const st = S.settings;
  const perm = ('Notification' in window) ? Notification.permission : 'unsupported';
  modal(`<span class="klabel">SETTINGS</span><h2 class="sec" style="font-size:20px;margin:6px 0 14px">专注与目标设置</h2>
  <div class="setform">
    <div class="field"><label>番茄时长（1–180 分钟）</label><input id="sPomo" type="number" min="1" max="180" value="${st.pomoMin}"></div>
    <div class="field"><label>休息时长（1–60 分钟）</label><input id="sBreak" type="number" min="1" max="60" value="${st.breakMin}"></div>
    <div class="field"><label>每日目标（0–1440 分钟）</label><input id="sGoal" type="number" min="0" max="1440" value="${st.dailyGoal}"></div>
    <div class="field"><label>每日必要留白（0–1440 分钟）</label><input id="sBuffer" type="number" min="0" max="1440" value="${st.buffer}"></div>
  </div>
  <div class="field" style="margin-top:12px"><label class="ckline"><input id="sNotify" type="checkbox" ${st.notify ? 'checked' : ''}> 完成/休息结束时发送浏览器通知</label>
  <div class="hint">权限状态：${perm === 'granted' ? '已授权' : perm === 'denied' ? '已被拒绝（将改用页内提示）' : perm === 'unsupported' ? '浏览器不支持（将改用页内提示）' : '未请求（保存时申请）'}</div></div>
  <div class="row" style="margin-top:14px"><button class="btn sm" id="mSetSave">保存设置</button></div>
  <p class="muted" style="font-size:12.5px;margin-top:10px">修改番茄/休息时长不会打断进行中的会话；留白变化会立即重算时间分配环图的未分配扇区；每日目标用于复盘「连续达标」。</p>
  <div class="hrline"></div>
  <span class="klabel">DATA</span><h2 class="sec" style="font-size:18px;margin:6px 0 12px">数据管理</h2>
  <div class="row"><button class="btn sm" id="mExport">导出 JSON</button><button class="btn ghost sm" id="mImport">导入 JSON</button><button class="btn ghost sm" id="mClear" style="color:var(--rose)">清空本机数据</button></div>
  <p class="muted" style="font-size:13px;margin-top:14px">未登录时数据保存在本机，登录后自动同步到服务器。你也可以随时导出 JSON 备份。</p>`);
  $('#mSetSave').onclick = async () => {
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(Number(v) || 0)));
    S.settings = {
      pomoMin: clamp($('#sPomo').value, 1, 180) || 25,
      breakMin: clamp($('#sBreak').value, 1, 60) || 5,
      dailyGoal: clamp($('#sGoal').value, 0, 1440),
      buffer: clamp($('#sBuffer').value, 0, 1440),
      notify: $('#sNotify').checked
    };
    if (S.settings.notify && 'Notification' in window && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') toast('未授权通知，将改用页内提示');
    }
    save(); $('#modal').classList.remove('on');
    paintFocusModes(); focusPaint(); paintAlloc(); paintReviewStats();
    toast('设置已保存');
  };
};
document.addEventListener('click', (e) => {
  if (e.target.id === 'mExport') doExport();
  if (e.target.id === 'mImport') $('#importFile').click();
  if (e.target.id === 'mClear') { localStorage.removeItem(KEY); S = def(); save(); location.reload(); }
});
function doExport() { const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `星航数据-${today()}.json`; a.click(); toast('已导出'); }
$('#exportBtn').onclick = doExport;
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { S = { ...def(), ...JSON.parse(await f.text()) }; S.settings = { ...def().settings, ...(S.settings || {}) }; S.focus = { ...def().focus, ...(S.focus || {}) }; S.taskMeta = S.taskMeta || {}; S.explore = S.explore || {}; save(); location.reload(); } catch { toast('文件格式不对'); } };
$('#aboutBtn').onclick = () => modal(`<span class="klabel">ABOUT</span><h2 class="sec" style="font-size:20px;margin:6px 0 12px">关于星航 StarVoyage</h2><p class="muted" style="font-size:13.5px;white-space:pre-wrap">桂林电子科技大学「你还爱我对不队」参赛作品 · 华为开发者大赛桂电站智能体创新赛。\n\n技术栈：华为云 Flexus 云服务器（广州）· OpenAI 兼容大模型 API 直连（SSE 流式，模型可配置）· 原生 HTML/CSS/JS 零依赖前端 · 本地规则引擎离线兜底。\n\n吉祥物：桂小星（桂花天线 + 星轨徽章）。\n校徽版权归桂林电子科技大学所有，仅用于本校学生参赛展示。\n\nMade by 周政</p>`);

let authMode = 'login';
let noticeData = null;
let noticeCategory = '全部';

function paintUser(user) {
  $('#authBtn').hidden = Boolean(user);
  const button = $('#userBtn');
  button.hidden = !user;
  button.classList.toggle('has-image', Boolean(user?.avatar));
  button.style.backgroundImage = user?.avatar ? `url("${user.avatar}")` : '';
  $('#userInitial').textContent = user ? (user.displayName || user.username).slice(0, 1).toUpperCase() : '';
}

function openAuth(mode = 'login') {
  authMode = mode;
  const register = authMode === 'register';
  modal(`<span class="klabel">STARVOYAGE ACCOUNT</span><h2 class="sec" style="font-size:22px;margin:6px 0 14px">${register ? '创建星航账号' : '登录星航'}</h2><p class="muted" style="font-size:13px">登录后，规划、打卡、复盘、聊天和课表会同步到服务器，换设备也能继续。</p><form id="authForm" class="auth-form"><div class="field"><label for="authUsername">账号</label><input id="authUsername" name="username" autocomplete="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" placeholder="3–32 位字母、数字或下划线" required></div>${register ? '<div class="field"><label for="authDisplayName">昵称（可选）</label><input id="authDisplayName" name="displayName" maxlength="24" placeholder="用于头像和个人中心"></div>' : ''}<div class="field"><label for="authPassword">密码</label><input id="authPassword" name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" minlength="8" maxlength="128" placeholder="至少 8 位" required></div><div id="authError" class="form-error" role="alert"></div><button class="btn" id="authSubmit" type="submit">${register ? '注册并登录' : '登录并同步'}</button></form><button class="btn ghost" id="authSwitch" style="width:100%;margin-top:10px">${register ? '已有账号？返回登录' : '没有账号？立即注册'}</button>`);
  $('#authSwitch').onclick = () => openAuth(register ? 'login' : 'register');
  $('#authForm').onsubmit = async (event) => {
    event.preventDefault();
    const button = $('#authSubmit');
    button.disabled = true;
    $('#authError').textContent = '';
    try {
      await cloud.authenticate(authMode, { username: $('#authUsername').value.trim(), password: $('#authPassword').value, displayName: $('#authDisplayName')?.value.trim() });
      $('#modal').classList.remove('on');
      toast('登录成功，数据已同步');
    } catch (error) {
      $('#authError').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function useSchedule(schedule) {
  $('#fCourses').value = schedule.courses.join('、');
  closeModal();
  go('plan');
  toast(`已填入 ${schedule.courses.length} 门课程，请核对后生成规划`);
}

function showSchedule(scheduleId) {
  const schedule = S.schedules.find((item) => item.id === scheduleId);
  if (!schedule) { toast('课表不存在或已删除'); return; }
  const entries = Array.isArray(schedule.entries) ? schedule.entries : [];
  const metadata = Object.entries(schedule.metadata || {}).filter(([key]) => !['学号', '姓名'].includes(key));
  modal(`<span class="klabel">MY SCHEDULE</span><h2 class="sec" style="font-size:21px;margin:6px 36px 4px 0">${esc(schedule.fileName)}</h2><p class="muted" style="font-size:12px">${schedule.courses.length} 门课程 · ${entries.length} 条上课安排</p><div class="profile-meta">${metadata.map(([key, value]) => `<span class="tag">${esc(key)} · ${esc(value)}</span>`).join('')}</div><div class="schedule-detail">${entries.map((entry) => `<article class="schedule-entry"><div class="spread"><b>${esc(entry.name)}</b><span class="tag t">${esc(entry.day || '星期未识别')} · ${esc(entry.time || '节次未识别')}</span></div><small>${esc(entry.weeks)} · 课程代码 ${esc(entry.code)}</small><small>${esc(entry.location || '地点未标注')}${entry.teacher ? ` · ${esc(entry.teacher)}` : ''}</small></article>`).join('') || '<p class="muted">没有可显示的上课安排。</p>'}</div><div class="row" style="margin-top:16px"><button class="btn" id="scheduleUse">用于智能规划</button><button class="btn ghost" id="scheduleBack">返回个人中心</button></div>`);
  $('#scheduleUse').onclick = () => useSchedule(schedule);
  $('#scheduleBack').onclick = () => showProfile('schedules');
}

function avatarMarkup(user, className = '') {
  const name = user.displayName || user.username;
  if (user.avatar) return `<img class="user-avatar ${className}" src="${esc(user.avatar)}" alt="${esc(name)}的头像">`;
  return `<span class="user-avatar ${className}">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

function profileStats() {
  return `<div class="profile-stats"><div><b>${S.plans.length}</b><span>学习规划</span></div><div><b>${S.schedules?.length || 0}</b><span>导入课表</span></div><div><b>${S.reviews.length}</b><span>每周复盘</span></div><div><b>${S.xp}</b><span>学习 XP</span></div></div>`;
}

function showProfile(tab = 'profile') {
  if (!cloud.user) { openAuth(); return; }
  const user = cloud.user;
  const schedules = Array.isArray(S.schedules) ? S.schedules : [];
  const tabs = [['profile', '资料设置'], ['schedules', '我的课表'], ['settings', '账号与数据']];
  let content = '';
  if (tab === 'profile') {
    content = `<div class="profile-edit"><div class="avatar-edit">${avatarMarkup(user, 'xlarge')}<div class="row"><button class="btn ghost sm" id="avatarChoose">更换头像</button><button class="btn ghost sm" id="avatarRemove" ${user.avatar ? '' : 'hidden'}>移除</button></div><small>原图最大 10MB，自动压缩为 WebP</small></div><div class="profile-fields"><div class="field"><label for="profileName">昵称</label><input id="profileName" maxlength="24" value="${esc(user.displayName || user.username)}"><div class="hint">昵称会同步到其他设备，账号 ${esc(user.username)} 不可修改</div></div><button class="btn" id="profileSave">保存资料</button></div></div>${profileStats()}`;
  } else if (tab === 'schedules') {
    content = `<div class="spread"><div><span class="klabel">MY SCHEDULES</span><h3 style="margin:4px 0 0">我的课表</h3></div><button class="btn sm" id="profileUpload">上传课表</button></div><div id="scheduleList">${schedules.length ? schedules.map((schedule) => `<div class="schedule-row"><div><b>${esc(schedule.fileName)}</b><small>${esc(schedule.metadata?.专业 || '专业未识别')} · ${schedule.courses.length} 门课程 · ${schedule.entries?.length || 0} 条安排</small><span class="schedule-date">导入于 ${new Date(schedule.importedAt).toLocaleDateString('zh-CN')}</span></div><div class="schedule-actions"><button class="btn ghost sm" data-schedule-view="${esc(schedule.id)}">查看</button><button class="btn ghost sm" data-schedule-use="${esc(schedule.id)}">用于规划</button><button class="iconbtn" data-schedule-delete="${esc(schedule.id)}" title="删除课表">×</button></div></div>`).join('') : '<p class="muted">还没有课表。上传学校导出的 DOCX 后，课程可用于智能规划。</p>'}</div>`;
  } else {
    content = `${profileStats()}<div class="settings-list"><button class="btn ghost" id="syncNow">立即同步到云端</button><button class="btn ghost" id="profileExport">导出我的数据</button>${user.role === 'admin' ? '<button class="btn ghost" id="adminUsersBtn">用户管理</button>' : ''}<button class="btn ghost danger" id="logoutBtn">退出当前账号</button></div><div class="bubble" style="margin-top:14px">账号创建于 ${new Date(user.createdAt).toLocaleDateString('zh-CN')}。退出登录不会删除本机或云端数据。</div>`;
  }
  modal(`<div class="profile-head">${avatarMarkup(user, 'large')}<div><h2 class="sec" style="font-size:21px;margin:0">${esc(user.displayName || user.username)}</h2><p class="muted" style="margin:4px 0 0">@${esc(user.username)}${user.role === 'admin' ? ' · 管理员' : ''}</p></div></div><div class="sync-status" id="syncStatus">${esc(cloud.status)}</div><div class="profile-tabs">${tabs.map(([id, label]) => `<button data-profile-tab="${id}" class="${id === tab ? 'on' : ''}">${label}</button>`).join('')}</div><div class="profile-panel">${content}</div>`);
  $$('[data-profile-tab]').forEach((button) => { button.onclick = () => showProfile(button.dataset.profileTab); });
  if (tab === 'profile') {
    $('#profileSave').onclick = async () => {
      try { await cloud.updateProfile({ displayName: $('#profileName').value.trim() }); showProfile('profile'); toast('昵称已保存并同步'); }
      catch (error) { toast(error.message); }
    };
    $('#avatarChoose').onclick = () => $('#avatarInput').click();
    $('#avatarRemove').onclick = async () => {
      try { await cloud.updateProfile({ avatar: '' }); showProfile('profile'); toast('已恢复默认头像'); }
      catch (error) { toast(error.message); }
    };
  }
  if (tab === 'schedules') {
    $('#profileUpload').onclick = () => $('#docxInput').click();
    $$('[data-schedule-view]').forEach((button) => { button.onclick = () => showSchedule(button.dataset.scheduleView); });
    $$('[data-schedule-use]').forEach((button) => { button.onclick = () => { const schedule = schedules.find((item) => item.id === button.dataset.scheduleUse); if (schedule) useSchedule(schedule); }; });
    $$('[data-schedule-delete]').forEach((button) => {
      button.onclick = async () => {
        if (!confirm('确定从本机和云端删除这份课表吗？')) return;
        S.schedules = schedules.filter((item) => item.id !== button.dataset.scheduleDelete);
        save();
        try { await cloud.saveNow(); showProfile('schedules'); toast('课表已删除'); }
        catch (error) { toast(`云端删除失败：${error.message}`); }
      };
    });
  }
  if (tab === 'settings') {
    $('#syncNow').onclick = () => cloud.saveNow().then(() => showProfile('settings')).catch((error) => toast(error.message));
    $('#profileExport').onclick = doExport;
    if (user.role === 'admin') $('#adminUsersBtn').onclick = showAdminUsers;
    $('#logoutBtn').onclick = async () => {
      try { await cloud.logout(); closeModal(); toast('已退出登录'); }
      catch (error) { toast(`退出失败：${error.message}`); }
    };
  }
}

async function showAdminUsers() {
  if (cloud.user?.role !== 'admin') { toast('仅管理员可访问用户管理'); return; }
  modal('<span class="klabel">ADMIN CONSOLE</span><h2 class="sec" style="font-size:22px">正在读取用户列表…</h2>');
  try {
    const data = await cloud.adminUsers();
    modal(`<div class="spread"><div><span class="klabel">ADMIN CONSOLE</span><h2 class="sec" style="font-size:22px;margin:4px 0 0">用户管理</h2></div><button class="btn ghost sm" id="adminRefresh">刷新</button></div><div class="admin-stats"><div><b>${data.total}</b><span>注册用户</span></div><div><b>${data.activeAdmins}</b><span>有效管理员</span></div></div><div class="admin-user-list">${data.users.map((user) => {
      const self = user.id === cloud.user.id;
      return `<article class="admin-user-row"><div class="admin-user-info"><div class="spread"><b>${esc(user.displayName)} <small>@${esc(user.username)}</small></b><span class="tag ${user.role === 'admin' ? 'v' : 't'}">${user.role === 'admin' ? '管理员' : '用户'}${user.disabled ? ' · 已停用' : ''}</span></div><small>规划 ${user.stats.plans} · 课表 ${user.stats.schedules} · 复盘 ${user.stats.reviews} · XP ${user.stats.xp}</small><small>注册于 ${new Date(user.createdAt).toLocaleDateString('zh-CN')}</small></div><div class="admin-actions"><button class="btn ghost sm" data-admin-role="${user.id}" data-role="${user.role}" ${self ? 'disabled' : ''}>${user.role === 'admin' ? '设为用户' : '设为管理员'}</button><button class="btn ghost sm" data-admin-disable="${user.id}" data-disabled="${user.disabled}" ${self ? 'disabled' : ''}>${user.disabled ? '启用' : '停用'}</button><button class="btn ghost sm admin-delete" data-admin-delete="${user.id}" ${self ? 'disabled' : ''}>删除</button></div></article>`;
    }).join('')}</div><div class="row" style="margin-top:16px"><button class="btn ghost" id="adminBack">返回个人中心</button></div>`);
    $('#adminRefresh').onclick = showAdminUsers;
    $('#adminBack').onclick = () => showProfile('settings');
    $$('[data-admin-role]').forEach((button) => {
      if (button.disabled) return;
      button.onclick = async () => {
        try { await cloud.adminAction(button.dataset.adminRole, { action: 'role', role: button.dataset.role === 'admin' ? 'user' : 'admin' }); toast('角色已更新'); await showAdminUsers(); }
        catch (error) { toast(error.message); }
      };
    });
    $$('[data-admin-disable]').forEach((button) => {
      if (button.disabled) return;
      button.onclick = async () => {
        const disabling = button.dataset.disabled !== 'true';
        if (!confirm(`确定${disabling ? '停用' : '启用'}这个账号吗？`)) return;
        try { await cloud.adminAction(button.dataset.adminDisable, { action: disabling ? 'disable' : 'enable' }); toast('账号状态已更新'); await showAdminUsers(); }
        catch (error) { toast(error.message); }
      };
    });
    $$('[data-admin-delete]').forEach((button) => {
      if (button.disabled) return;
      button.onclick = async () => {
        if (!confirm('确定永久删除该用户及其云端数据吗？此操作不可恢复。')) return;
        try { await cloud.adminDelete(button.dataset.adminDelete); toast('用户已删除'); await showAdminUsers(); }
        catch (error) { toast(error.message); }
      };
    });
  } catch (error) {
    toast(error.message);
    showProfile();
  }
}

function renderNotices() {
  const categories = ['全部', '竞赛', '就业', '学术', '教务', '通知'];
  const items = (noticeData?.items || []).filter((item) => noticeCategory === '全部' || item.category === noticeCategory);
  modal(`<div class="spread"><div><span class="klabel">GUET NOTICE</span><h2 class="sec" style="font-size:22px;margin:4px 0 0">学校通知</h2></div><button class="btn ghost sm" id="noticeRefresh">刷新</button></div><p class="muted" style="font-size:12px;margin-top:8px">来源：桂林电子科技大学官网${noticeData?.updatedAt ? ` · ${new Date(noticeData.updatedAt).toLocaleString('zh-CN')}` : ''}</p><div class="notice-tabs">${categories.map((category) => `<button class="${category === noticeCategory ? 'on' : ''}" data-category="${category}">${category}</button>`).join('')}</div><div class="notice-list">${items.length ? items.map((item) => `<article class="notice-item"><div class="notice-meta"><span class="tag t">${esc(item.category)}</span><span>${esc(item.date || '日期待确认')} · ${esc(item.source)}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.summary)}</p><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">查看原通知 →</a></article>`).join('') : `<p class="muted" style="padding:24px 0;text-align:center">${esc(noticeData?.error || '该分类暂时没有通知')}</p>`}</div>${noticeData?.stale && noticeData?.error ? `<p class="form-error">${esc(noticeData.error)}</p>` : ''}`);
  $('#noticeRefresh').onclick = () => openNotices(true);
  $$('.notice-tabs button').forEach((button) => { button.onclick = () => { noticeCategory = button.dataset.category; renderNotices(); }; });
}

async function openNotices(force = false) {
  modal('<span class="klabel">GUET NOTICE</span><h2 class="sec" style="font-size:22px">正在读取学校官网通知…</h2><p class="muted">只读取公开页面，不需要学校账号。</p>');
  try {
    noticeData = await cloud.notices(force);
    renderNotices();
  } catch (error) {
    modal(`<h2 class="sec" style="font-size:22px">通知暂时不可用</h2><p class="form-error">${esc(error.message)}</p><button class="btn" id="noticeRetry">重试</button>`);
    $('#noticeRetry').onclick = () => openNotices(true);
  }
}

$('#authBtn').onclick = () => openAuth();
$('#userBtn').onclick = () => showProfile();
$('#noticeBtn').onclick = () => openNotices();
$('#docxPlanBtn').onclick = () => {
  if (!cloud.user) { toast('登录后即可上传并同步课表'); openAuth(); return; }
  $('#docxInput').click();
};
$('#docxInput').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  toast('正在解析课表，请稍候…');
  try {
    const schedule = await cloud.importDocx(file);

    $('#fCourses').value = schedule.courses.join('、');
    save();
    showProfile('schedules');
    toast(`已导入 ${schedule.courses.length} 门课程并同步`);
  } catch (error) {
    toast(error.message);
  }
};

function readImageData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('头像读取失败'));
    reader.readAsDataURL(file);
  });
}
function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('头像图片解析失败'));
    image.src = source;
  });
}
async function compressAvatar(file) {
  const image = await loadImage(await readImageData(file));
  const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/webp', 0.86);
}
$('#avatarInput').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('头像仅支持 PNG、JPEG 或 WebP'); return; }
  if (file.size > 10 * 1024 * 1024) { toast('头像原图不能超过 10MB'); return; }
  try {
    const avatar = await compressAvatar(file);
    if (avatar.length > 3000000) throw new Error('压缩后头像仍过大，请更换图片');
    await cloud.updateProfile({ avatar });
    showProfile('profile');
    toast('头像已压缩并同步');
  } catch (error) {
    toast(error.message);
  }
};

cloud = new Cloud({
  getState: () => S,
  replaceState: (state) => {
    S = { ...def(), ...state };
    S.settings = { ...def().settings, ...(S.settings || {}) };
    S.focus = { ...def().focus, ...(S.focus || {}) };
    S.taskMeta = S.taskMeta || {};
    S.explore = S.explore || {};
    localStorage.setItem(KEY, JSON.stringify(S));
    paintXp(); paintHome(); paintPlanList(); paintTasks(); paintReview(); paintAlloc(); paintReviewStats(); paintFocusAll();
  },
  onUser: paintUser,
  onStatus: (status) => { const element = $('#syncStatus'); if (element) element.textContent = status; }
});
cloud.init();

/* ---------- 启动 ---------- */
paintXp(); paintHome(); paintPlanList(); paintReview(); paintAlloc(); paintReviewStats(); paintFocusAll(); watch();