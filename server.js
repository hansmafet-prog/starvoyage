import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvironment } from './src/server/env.js';
import { createPlan } from './src/server/planner-service.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicFiles = new Set([
  '/index.html',
  '/src/api.js',
  '/src/app.js',
  '/src/course-parser.js',
  '/src/gamification.js',
  '/src/plan-normalizer.js',
  '/src/planner.js',
  '/src/sample-data.js',
  '/src/storage.js',
  '/src/styles.css'
]);
const publicDirectories = ['/vendor/tabler/'];
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
};

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 65536) throw new Error('请求内容过大');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createAppServer() {
  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/api/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }
    if (url.pathname === '/api/plan') {
      if (request.method !== 'POST') {
        sendJson(response, 405, { message: '规划接口仅支持 POST 请求' });
        return;
      }
      try {
        const body = await readJson(request);
        if (!body?.profile || typeof body.profile !== 'object') {
          sendJson(response, 400, { message: '请提供有效的规划信息' });
          return;
        }
        const result = await createPlan(body.profile, body.engine);
        sendJson(response, 200, result);
      } catch {
        sendJson(response, 400, { message: '规划请求格式无效，请检查后重试' });
      }
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      response.end('仅支持 GET 和 HEAD 请求');
      return;
    }

    try {
      const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
      const isPublic = !pathname.includes('..') && (publicFiles.has(pathname) || publicDirectories.some((directory) => pathname.startsWith(directory)));
      if (!isPublic) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        response.end('页面不存在');
        return;
      }
      const filePath = resolve(root, `.${pathname}`);
      if (!filePath.startsWith(root)) {
        response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('禁止访问');
        return;
      }
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('页面不存在');
        return;
      }
      const content = await readFile(filePath);
      response.writeHead(200, {
        'Content-Type': contentTypes[extname(filePath).toLowerCase()] || 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      const status = error instanceof URIError ? 400 : 404;
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(status === 400 ? '请求地址无效' : '页面不存在');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnvironment();
  const portIndex = process.argv.indexOf('--port');
  const requestedPort = portIndex >= 0 ? process.argv[portIndex + 1] : process.env.PORT;
  const parsedPort = Number(requestedPort || 4173);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 4173;
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`知涯学业规划助手已启动：http://${host}:${port}`);
  });
}