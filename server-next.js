import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePlan } from './src/planner.js';
import { loadEnvironment } from './src/server/env.js';
import { parseDocxSchedule } from './src/server/docx-parser.js';
import { parsePdfSchedule } from './src/server/pdf-parser.js';
import { createUser, verifyUser, createSession, getUserBySession, deleteSession, getUserState, saveUserState, listUsers, setUserDisabled, setUserRole, deleteUser, updateUserProfile } from './src/server/user-store.js';
import { getNotices } from './src/server/notices.js';
import { runAgentChat } from './src/server/agent-service.js';
import { analyzeScheduleSlots } from './src/schedule-slots.js';

loadEnvironment();
const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(PROJECT_ROOT, 'app-next');
const PORT = Number(process.env.PORT || 4174);
const HOST = process.env.HOST || '0.0.0.0';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const SHARED_FILES = {
  '/shared/planner.js': path.join(PROJECT_ROOT, 'src', 'planner.js'),
  '/shared/course-parser.js': path.join(PROJECT_ROOT, 'src', 'course-parser.js'),
  '/shared/dates.js': path.join(PROJECT_ROOT, 'src', 'dates.js'),
  '/shared/focus.js': path.join(PROJECT_ROOT, 'src', 'focus.js'),
  '/shared/stats.js': path.join(PROJECT_ROOT, 'src', 'stats.js'),
  '/shared/schedule-slots.js': path.join(PROJECT_ROOT, 'src', 'schedule-slots.js'),
  '/shared/state-merge.js': path.join(PROJECT_ROOT, 'src', 'state-merge.js')
};
const maasReady = () => typeof process.env.MAAS_API_KEY === 'string' && process.env.MAAS_API_KEY.trim().length > 0;
const maasBase = () => (process.env.MAAS_BASE_URL || 'https://api.modelarts-maas.com/v2').replace(/\/+$/, '');
const maasModel = () => process.env.MAAS_MODEL || 'qwen-plus';
const SYSTEM_CHAT = '你是「桂小星」，桂林电子科技大学学业生涯导航助手星航的AI智能体顾问。面向中国大学生（尤其桂电），回答保研/考研/就业/考公/出国/竞赛/证书/学习方法/转专业等问题。要求：中文、具体可执行、分点清晰、结合大一到大四时间线；优先结合学生画像与工具检索结果，不虚构学校政策与数据，政策类提醒以学校官方通知为准；语气温暖鼓励、简洁不啰嗦；适当用**加粗**与- 分点。';
const SYSTEM_PLAN = '你是大学生学业规划引擎。根据用户profile（courses课程、goal目标、grade年级、weeklyHours每周小时、performance薄弱点、scheduleSummary课表忙闲分布）输出纯JSON（不要Markdown代码块、不要解释），结构：{"analysis":"一段150字内现状与目标差距分析","priorities":[{"name":"课程名","reason":"理由","action":"具体动作","weeklyHours":数字}],"phases":[{"weeks":"第1-4周","focus":"阶段主题","tasks":["任务1","任务2","任务3"]}恰好3个阶段],"weekly_template":{"monday":"...","tuesday":"...","wednesday":"...","thursday":"...","friday":"...","saturday":"...","sunday":"..."},"risks":["风险提醒1","风险提醒2"]}。priorities 3-4项且weeklyHours总和不超过weeklyHours；若有scheduleSummary则每周模板需避开满课时段优先利用无课/轻课日；tasks每阶段3-4条、可执行、含检查点；不虚构成绩与政策。';
const authAttempts = new Map();

function readBody(req, limit = 6e6) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > limit) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

function readRawBody(req, limit = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('file too large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function json(res, code, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf('=');
    return [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
  }));
}

function sessionToken(req) {
  return cookies(req).xh_session || '';
}

function sessionCookie(req, token, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === 'true';
  return `xh_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function authUser(req) {
  return getUserBySession(sessionToken(req));
}

function requireUser(req, res) {
  const user = authUser(req);
  if (!user) json(res, 401, { error: '请先登录' });
  if (user && !sameOrigin(req)) {
    json(res, 403, { error: '请求来源无效' });
    return null;
  }
  return user;
}

function requireAdmin(req, res) {
  const user = requireUser(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    json(res, 403, { error: '仅管理员可执行此操作' });
    return null;
  }
  return user;
}

function allowAuthAttempt(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const current = authAttempts.get(key) || { count: 0, resetAt: now + 10 * 60 * 1000 };
  if (current.resetAt <= now) {
    current.count = 0;
    current.resetAt = now + 10 * 60 * 1000;
  }
  current.count += 1;
  authAttempts.set(key, current);
  return current.count <= 30;
}

async function maasFetch(messages, { stream = false, timeout = 60000, maxTokens = 2400, tools, tool_choice } = {}) {
  const payload = { model: maasModel(), messages, stream, temperature: 0.4, max_tokens: maxTokens };
  if (Array.isArray(tools) && tools.length) {
    payload.tools = tools;
    if (tool_choice) payload.tool_choice = tool_choice;
  }
  const res = await fetch(`${maasBase()}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.MAAS_API_KEY}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw new Error(`maas ${res.status}`);
  return res;
}

async function handleChat(req, res) {
  const { messages, context } = await readBody(req);
  const msgs = Array.isArray(messages) ? messages.slice(-14).filter((message) => message && typeof message.content === 'string' && ['user', 'assistant', 'system'].includes(message.role)).map((message) => ({ role: message.role, content: message.content.slice(0, 6000) })) : [];
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json(res, 400, { error: 'messages invalid' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  try {
    await runAgentChat({
      messages: msgs,
      context,
      systemPrompt: SYSTEM_CHAT,
      maasReady,
      maasFetch,
      getNotices,
      emit: send
    });
    res.write('data: [DONE]\n\n');
    res.end();
  } catch {
    send({ error: 'upstream' });
    res.write('data: [DONE]\n\n');
    res.end();
  }
}

function validModelPlan(plan) {
  return Boolean(plan && typeof plan === 'object' && !Array.isArray(plan) && Array.isArray(plan.priorities) && plan.priorities.length > 0 && Array.isArray(plan.phases) && plan.phases.length >= 3 && plan.phases.every((phase) => phase && typeof phase === 'object' && Array.isArray(phase.tasks) && phase.tasks.length > 0 && phase.tasks.every((task) => typeof task === 'string' && task.trim())));
}

function refinePlanLocally(previousPlan, feedback) {
  const plan = JSON.parse(JSON.stringify(previousPlan));
  const note = String(feedback || '').trim().slice(0, 160);
  const adjustment = `根据你的补充「${note}」，已保留原航线并加入调整检查点。`;
  if (Array.isArray(plan.analysis)) plan.analysis.push({ title: '本次调整', label: '反馈', content: adjustment });
  else if (typeof plan.analysis === 'string' && plan.analysis.trim()) plan.analysis = `${plan.analysis}\n\n${adjustment}`;
  else plan.analysis = adjustment;
  if (plan.phases?.[0]?.tasks) {
    plan.phases[0].tasks.push(`根据反馈调整：${note}（本周检查一次可执行性）`);
  }
  if (!Array.isArray(plan.risks)) plan.risks = [];
  if (!plan.risks.includes('需定期核对调整意见是否真正改善执行效果。')) plan.risks.push('需定期核对调整意见是否真正改善执行效果。');
  return plan;
}

async function handlePlan(req, res) {
  const { profile, engine, feedback, previousPlan } = await readBody(req);
  if (!profile || typeof profile.courses !== 'string' || !profile.courses.trim() || typeof profile.goal !== 'string' || !profile.goal.trim()) return json(res, 400, { error: 'profile invalid' });
  const scheduleSlots = Array.isArray(profile.scheduleEntries) && profile.scheduleEntries.length
    ? analyzeScheduleSlots(profile.scheduleEntries)
    : null;
  const scheduleSummary = String(profile.scheduleSummary || scheduleSlots?.summaryText || '').slice(0, 600);
  const safe = {
    courses: profile.courses.slice(0, 8000),
    goal: profile.goal.slice(0, 500),
    grade: String(profile.grade || '').slice(0, 20),
    weeklyHours: Number(profile.weeklyHours) || 12,
    performance: String(profile.performance || '').slice(0, 2000),
    ...(scheduleSummary ? { scheduleSummary } : {})
  };
  const refining = typeof feedback === 'string' && feedback.trim().length > 0;
  if (refining && !validModelPlan(previousPlan)) return json(res, 400, { error: '缺少可调整的有效航线' });
  const base = refining ? refinePlanLocally(previousPlan, feedback) : generatePlan({ ...safe, scheduleSlots });
  if (engine === 'rule' || !maasReady()) return json(res, 200, { plan: base, meta: { engine: 'rule', fallback: engine !== 'rule', message: refining ? 'AI 暂不可用，已根据你的反馈补充本地调整检查点' : '当前为本地规则生成' } });
  try {
    const prompt = refining ? { profile: safe, currentPlan: previousPlan, feedback: feedback.trim().slice(0, 1200), instruction: '请综合原始信息、当前航线和用户的新要求，输出完整修订版 JSON。保持原有有效内容、三个阶段、优先课程、每周模板和风险提醒，直接回应反馈，不要只给建议。' } : safe;
    const upstream = await maasFetch([{ role: 'system', content: SYSTEM_PLAN }, { role: 'user', content: JSON.stringify(prompt) }], { stream: false, timeout: 60000, maxTokens: refining ? 3000 : 2600 });
    const data = await upstream.json();
    let content = data?.choices?.[0]?.message?.content || '';
    content = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    if (start >= 0 && end > start) content = content.slice(start, end + 1);
    const plan = JSON.parse(content);
    if (!validModelPlan(plan)) throw new Error('bad plan');
    return json(res, 200, { plan, meta: { engine: 'maas', model: maasModel(), fallback: false, message: refining ? `已根据你的反馈继续完善航线 · ${maasModel()}` : `当前由大模型 ${maasModel()} 生成` } });
  } catch {
    return json(res, 200, { plan: base, meta: { engine: 'rule', fallback: true, message: refining ? 'AI 暂不可用，已根据你的反馈补充本地调整检查点' : 'AI 暂不可用，已用本地规则生成' } });
  }
}

async function handleRegister(req, res) {
  if (!sameOrigin(req)) return json(res, 403, { error: '请求来源无效' });
  if (!allowAuthAttempt(req)) return json(res, 429, { error: '尝试次数过多，请稍后再试' });
  const body = await readBody(req);
  try {
    const user = createUser(body);
    const session = createSession(user.id);
    return json(res, 201, { user }, { 'Set-Cookie': sessionCookie(req, session.token, 7 * 24 * 60 * 60) });
  } catch (error) {
    return json(res, 400, { error: error.message });
  }
}

async function handleLogin(req, res) {
  if (!sameOrigin(req)) return json(res, 403, { error: '请求来源无效' });
  if (!allowAuthAttempt(req)) return json(res, 429, { error: '尝试次数过多，请稍后再试' });
  const body = await readBody(req);
  const user = verifyUser(body.username, body.password);
  if (!user) return json(res, 401, { error: '账号或密码不正确' });
  const session = createSession(user.id);
  return json(res, 200, { user }, { 'Set-Cookie': sessionCookie(req, session.token, 7 * 24 * 60 * 60) });
}

async function handleScheduleImport(req, res, user) {
  const buffer = await readRawBody(req);
  if (!buffer.length) return json(res, 400, { error: '没有收到课表文件' });
  try {
    let fileName = 'schedule.docx';
    try { fileName = decodeURIComponent(req.headers['x-file-name'] || fileName).slice(0, 120); } catch {}
    const isPdf = /\.pdf$/i.test(fileName) || buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    const parsed = isPdf ? await parsePdfSchedule(buffer) : parseDocxSchedule(buffer);
    if (!parsed.courses.length) return json(res, 422, { error: '未识别到课程，请确认这是学校导出的文字版课表，或改为手动粘贴' });
    const schedule = { id: `sch-${Date.now().toString(36)}`, fileName, importedAt: new Date().toISOString(), ...parsed };
    const current = getUserState(user.id).state;
    const schedules = [schedule, ...(Array.isArray(current.schedules) ? current.schedules : [])].slice(0, 6);
    saveUserState(user.id, { ...current, schedules });
    return json(res, 200, { schedule });
  } catch (error) {
    return json(res, 400, { error: `课表解析失败：${error.message}` });
  }
}

async function handleAdminAction(req, res, admin, targetId) {
  const body = await readBody(req);
  try {
    if (body.action === 'disable') return json(res, 200, setUserDisabled(admin.id, targetId, true));
    if (body.action === 'enable') return json(res, 200, setUserDisabled(admin.id, targetId, false));
    if (body.action === 'role') return json(res, 200, setUserRole(admin.id, targetId, body.role));
    return json(res, 400, { error: '管理操作无效' });
  } catch (error) {
    return json(res, 400, { error: error.message });
  }
}

function serveStatic(req, res, urlPath) {
  const rel = decodeURIComponent(urlPath.split('?')[0]);
  const pathname = rel === '/' || rel === '' ? '/index.html' : rel;
  const file = SHARED_FILES[pathname] || path.normalize(path.join(ROOT, pathname));
  if (!SHARED_FILES[pathname] && !file.startsWith(ROOT)) return json(res, 403, { error: 'forbidden' });
  fs.stat(file, (error, stats) => {
    if (error || !stats.isFile()) return json(res, 404, { error: 'not found' });
    const ext = path.extname(file).toLowerCase();
    const revalidate = ext === '.html' || ext === '.css' || ext === '.js';
    const cache = revalidate ? 'no-cache' : 'public, max-age=3600';
    const etag = `"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': stats.size, ETag: etag, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health' && req.method === 'GET') return json(res, 200, { maas: maasReady(), configured: maasReady(), model: maasReady() ? maasModel() : null, accounts: true, notices: true });
    if (url.pathname === '/api/auth/register' && req.method === 'POST') return await handleRegister(req, res);
    if (url.pathname === '/api/auth/login' && req.method === 'POST') return await handleLogin(req, res);
    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 403, { error: '请求来源无效' });
      deleteSession(sessionToken(req));
      return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (url.pathname === '/api/auth/me' && req.method === 'GET') return json(res, 200, { user: authUser(req) });
    if (url.pathname === '/api/user/state' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      return json(res, 200, getUserState(user.id));
    }
    if (url.pathname === '/api/user/state' && req.method === 'PUT') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      return json(res, 200, saveUserState(user.id, body.state));
    }
    if (url.pathname === '/api/user/schedule/import' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      return await handleScheduleImport(req, res, user);
    }
    if (url.pathname === '/api/user/profile' && req.method === 'PATCH') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      try { return json(res, 200, { user: updateUserProfile(user.id, body) }); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (url.pathname === '/api/admin/users' && req.method === 'GET') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      return json(res, 200, listUsers());
    }
    const adminUserMatch = url.pathname.match(/^\/api\/admin\/users\/(u-[a-f0-9]{24})$/);
    if (adminUserMatch && req.method === 'PATCH') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      return await handleAdminAction(req, res, admin, adminUserMatch[1]);
    }
    if (adminUserMatch && req.method === 'DELETE') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      try { return json(res, 200, deleteUser(admin.id, adminUserMatch[1])); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (url.pathname === '/api/notices' && req.method === 'GET') return json(res, 200, await getNotices(url.searchParams.get('refresh') === '1'));
    if (url.pathname === '/api/chat' && req.method === 'POST') return await handleChat(req, res);
    if (url.pathname === '/api/plan' && req.method === 'POST') return await handlePlan(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
    return serveStatic(req, res, req.url);
  } catch {
    if (!res.headersSent) json(res, 500, { error: 'internal' });
    else res.end();
  }
});
server.listen(PORT, HOST, () => console.log(`starvoyage listening on ${HOST}:${PORT}, maas=${maasReady()}`));