import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePlan } from './src/planner.js';
import { loadEnvironment } from './src/server/env.js';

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
  '/shared/stats.js': path.join(PROJECT_ROOT, 'src', 'stats.js')
};
const maasReady = () => typeof process.env.MAAS_API_KEY === 'string' && process.env.MAAS_API_KEY.trim().length > 0;
const maasBase = () => (process.env.MAAS_BASE_URL || 'https://api.modelarts-maas.com/v2').replace(/\/+$/, '');
const maasModel = () => process.env.MAAS_MODEL || 'qwen-plus';
const SYSTEM_CHAT = '你是「桂小星」，桂林电子科技大学学业生涯导航助手星航的AI顾问。面向中国大学生（尤其桂电），回答保研/考研/就业/考公/出国/竞赛/证书/学习方法/转专业等问题。要求：中文、具体可执行、分点清晰、结合大一到大四时间线；不虚构学校政策与数据，政策类提醒以学校官方通知为准；语气温暖鼓励、简洁不啰嗦；适当用**加粗**与- 分点。';
const SYSTEM_PLAN = '你是大学生学业规划引擎。根据用户profile（courses课程、goal目标、grade年级、weeklyHours每周小时、performance薄弱点）输出纯JSON（不要Markdown代码块、不要解释），结构：{"analysis":"一段150字内现状与目标差距分析","priorities":[{"name":"课程名","reason":"理由","action":"具体动作","weeklyHours":数字}],"phases":[{"weeks":"第1-4周","focus":"阶段主题","tasks":["任务1","任务2","任务3"]}恰好3个阶段],"weekly_template":{"monday":"...","tuesday":"...","wednesday":"...","thursday":"...","friday":"...","saturday":"...","sunday":"..."},"risks":["风险提醒1","风险提醒2"]}。priorities 3-4项且weeklyHours总和不超过weeklyHours；tasks每阶段3-4条、可执行、含检查点；不虚构成绩与政策。';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2e6) {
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

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

async function maasFetch(messages, { stream = false, timeout = 60000, maxTokens = 2400 } = {}) {
  const res = await fetch(`${maasBase()}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.MAAS_API_KEY}` },
    body: JSON.stringify({ model: maasModel(), messages, stream, temperature: 0.4, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw new Error(`maas ${res.status}`);
  return res;
}

async function handleChat(req, res) {
  const { messages } = await readBody(req);
  const msgs = Array.isArray(messages) ? messages.slice(-14).filter((message) => message && typeof message.content === 'string' && ['user', 'assistant', 'system'].includes(message.role)).map((message) => ({ role: message.role, content: message.content.slice(0, 6000) })) : [];
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json(res, 400, { error: 'messages invalid' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  if (!maasReady()) {
    res.write('data: [DONE]\n\n');
    return res.end();
  }
  try {
    const upstream = await maasFetch([{ role: 'system', content: SYSTEM_CHAT }, ...msgs], { stream: true, timeout: 90000, maxTokens: 1600 });
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const normalized = line.trim();
        if (!normalized.startsWith('data:')) continue;
        const payload = normalized.slice(5).trim();
        if (payload === '[DONE]') {
          res.write('data: [DONE]\n\n');
          return res.end();
        }
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) send({ choices: [{ delta: { content: delta } }] });
        } catch {}
      }
    }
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

async function handlePlan(req, res) {
  const { profile, engine } = await readBody(req);
  if (!profile || typeof profile.courses !== 'string' || !profile.courses.trim() || typeof profile.goal !== 'string' || !profile.goal.trim()) return json(res, 400, { error: 'profile invalid' });
  const safe = { courses: profile.courses.slice(0, 8000), goal: profile.goal.slice(0, 500), grade: String(profile.grade || '').slice(0, 20), weeklyHours: Number(profile.weeklyHours) || 12, performance: String(profile.performance || '').slice(0, 2000) };
  const base = generatePlan(safe);
  if (engine === 'rule' || !maasReady()) return json(res, 200, { plan: base, meta: { engine: 'rule', fallback: engine !== 'rule', message: '当前为本地规则生成' } });
  try {
    const upstream = await maasFetch([{ role: 'system', content: SYSTEM_PLAN }, { role: 'user', content: JSON.stringify(safe) }], { stream: false, timeout: 60000, maxTokens: 2600 });
    const data = await upstream.json();
    let content = data?.choices?.[0]?.message?.content || '';
    content = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    if (start >= 0 && end > start) content = content.slice(start, end + 1);
    const plan = JSON.parse(content);
    if (!validModelPlan(plan)) throw new Error('bad plan');
    return json(res, 200, { plan, meta: { engine: 'maas', model: maasModel(), fallback: false, message: `当前由大模型 ${maasModel()} 生成` } });
  } catch {
    return json(res, 200, { plan: base, meta: { engine: 'rule', fallback: true, message: 'AI 暂不可用，已用本地规则生成' } });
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
    // html/css/js 走协商缓存：每次校验 ETag，未变 304、变了立即取新，避免发布后浏览器拿旧缓存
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
    if (url.pathname === '/api/health' && req.method === 'GET') return json(res, 200, { maas: maasReady(), configured: maasReady(), model: maasReady() ? maasModel() : null });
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