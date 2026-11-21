/* ===== 星航 StarVoyage · 服务端（零依赖，Node 18+） =====
   静态服务 app-next/ + 三个 API：
   POST /api/chat  {messages}          -> SSE 流式（华为云 MaaS DeepSeek，OpenAI 兼容）
   POST /api/plan  {profile, engine?}  -> 12周规划 JSON（MaaS；失败/无密钥回退本地规则）
   GET  /api/health                    -> {maas:boolean, model}
   密钥仅读环境变量 MAAS_API_KEY / MAAS_BASE_URL / MAAS_MODEL，绝不进仓库与响应。 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePlan } from './src/planner.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'app-next');
const PORT = Number(process.env.PORT || 4174);
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

const maasReady = () => typeof process.env.MAAS_API_KEY === 'string' && process.env.MAAS_API_KEY.trim().length > 0;
const maasBase = () => (process.env.MAAS_BASE_URL || 'https://api.modelarts-maas.com/v2').replace(/\/+$/, '');
const maasModel = () => process.env.MAAS_MODEL || 'qwen-plus';

const SYSTEM_CHAT = '你是「桂小星」，桂林电子科技大学学业生涯导航助手星航的AI顾问。面向中国大学生（尤其桂电），回答保研/考研/就业/考公/出国/竞赛/证书/学习方法/转专业等问题。要求：中文、具体可执行、分点清晰、结合大一到大四时间线；不虚构学校政策与数据，政策类提醒以学校官方通知为准；语气温暖鼓励、简洁不啰嗦；适当用**加粗**与- 分点。';
const SYSTEM_PLAN = '你是大学生学业规划引擎。根据用户profile（courses课程、goal目标、grade年级、weeklyHours每周小时、performance薄弱点）输出纯JSON（不要Markdown代码块、不要解释），结构：{"analysis":"一段150字内现状与目标差距分析","priorities":[{"name":"课程名","reason":"理由","action":"具体动作","weeklyHours":数字}],"phases":[{"weeks":"第1-4周","focus":"阶段主题","tasks":["任务1","任务2","任务3"]}恰好3个阶段],"weekly_template":{"monday":"...","tuesday":"...","wednesday":"...","thursday":"...","friday":"...","saturday":"...","sunday":"..."},"risks":["风险提醒1","风险提醒2"]}。priorities 3-4项且weeklyHours总和不超过weeklyHours；tasks每阶段3-4条、可执行、含检查点；不虚构成绩与政策。';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = ''; req.on('data', (c) => { b += c; if (b.length > 2e6) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function json(res, code, obj) { const s = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(s); }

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
  const msgs = Array.isArray(messages) ? messages.slice(-14).filter((m) => m && typeof m.content === 'string' && ['user', 'assistant', 'system'].includes(m.role)).map((m) => ({ role: m.role, content: m.content.slice(0, 6000) })) : [];
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json(res, 400, { error: 'messages invalid' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  if (!maasReady()) { res.write('data: [DONE]\n\n'); return res.end(); }
  try {
    const upstream = await maasFetch([{ role: 'system', content: SYSTEM_CHAT }, ...msgs], { stream: true, timeout: 90000, maxTokens: 1600 });
    const reader = upstream.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const ln of lines) {
        const t = ln.trim(); if (!t.startsWith('data:')) continue;
        const payload = t.slice(5).trim();
        if (payload === '[DONE]') { res.write('data: [DONE]\n\n'); return res.end(); }
        try { const j = JSON.parse(payload); const d = j.choices?.[0]?.delta?.content; if (d) send({ choices: [{ delta: { content: d } }] }); } catch { /* skip */ }
      }
    }
    res.write('data: [DONE]\n\n'); res.end();
  } catch { res.write('data: [DONE]\n\n'); res.end(); }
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
    // 模型可能在 JSON 前后附加说明文字：截取首个 { 到末个 } 再解析
    const bs = content.indexOf('{'), be = content.lastIndexOf('}');
    if (bs >= 0 && be > bs) content = content.slice(bs, be + 1);
    const plan = JSON.parse(content);
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.phases)) throw new Error('bad plan');
    return json(res, 200, { plan, meta: { engine: 'maas', model: maasModel(), fallback: false, message: '当前由华为云 MaaS DeepSeek 生成' } });
  } catch {
    return json(res, 200, { plan: base, meta: { engine: 'rule', fallback: true, message: 'AI 暂不可用，已用本地规则生成' } });
  }
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return json(res, 403, { error: 'forbidden' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, { error: 'not found' });
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/health' && req.method === 'GET') return json(res, 200, { maas: maasReady(), model: maasReady() ? maasModel() : null });
    if (u.pathname === '/api/chat' && req.method === 'POST') return await handleChat(req, res);
    if (u.pathname === '/api/plan' && req.method === 'POST') return await handlePlan(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
    // 用原始 req.url 而非 new URL().pathname：后者会归一化 dot-segments，使穿越防护失效
    return serveStatic(req, res, req.url);
  } catch (e) {
    if (!res.headersSent) json(res, 500, { error: 'internal' }); else res.end();
  }
});
server.listen(PORT, '0.0.0.0', () => console.log(`starvoyage listening on ${PORT}, maas=${maasReady()}`));