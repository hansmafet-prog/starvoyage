const SOURCES = [
  { name: '学校通知公告', url: 'https://www.guet.edu.cn/tzgg/list.htm', limit: 8 },
  { name: '学术信息', url: 'https://www.guet.edu.cn/xsxx/list.htm', limit: 5 }
];
const CACHE_TIME = 10 * 60 * 1000;
const FORCE_COOLDOWN = 60 * 1000;
let cache = { updatedAt: 0, items: [], stale: false, error: '' };
let pending = null;

function decode(value) {
  const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
  return String(value || '').replace(/&(?:amp|lt|gt|quot|nbsp);|&#39;|&#(\d+);|&#x([0-9a-f]+);/gi, (match, decimal, hex) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return entities[match] || match;
  });
}

function cleanText(html) {
  return decode(String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function categorizeNotice(title) {
  if (/竞赛|大赛|比赛|挑战杯|蓝桥杯|ROBOCON|智能车/i.test(title)) return '竞赛';
  if (/招聘|就业|实习|校企|职业|工作/.test(title)) return '就业';
  if (/讲座|讲学|学术|论坛|报告/.test(title)) return '学术';
  if (/考试|报名|教务|课程|成绩|选课|四六级/.test(title)) return '教务';
  return '通知';
}

function dateFrom(url, nearby) {
  const fromUrl = url.match(/\/(20\d{2})\/(\d{2})(\d{2})\//);
  if (fromUrl) return `${fromUrl[1]}-${fromUrl[2]}-${fromUrl[3]}`;
  const explicit = nearby.match(/20\d{2}[-./年]\d{1,2}[-./月]\d{1,2}/)?.[0];
  return explicit ? explicit.replace(/[年月]/g, '-').replace(/日/g, '').replace(/[./]/g, '-') : '';
}

export function parseNoticeList(html, source) {
  const items = [];
  const seen = new Set();
  for (const match of String(html).matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try {
      const parsed = new URL(decode(match[1]), source.url);
      if (!['http:', 'https:'].includes(parsed.protocol) || !(parsed.hostname === 'guet.edu.cn' || parsed.hostname.endsWith('.guet.edu.cn'))) continue;
      url = parsed.toString();
    } catch { continue; }
    const title = cleanText(match[2]).replace(/\[图\]|（图）|\(图\)/g, '').trim();
    if (!url.includes('/page.htm') || title.length < 6 || seen.has(url)) continue;
    seen.add(url);
    const nearby = String(html).slice(match.index, match.index + match[0].length + 500);
    items.push({ id: url, title, url, source: source.name, date: dateFrom(url, nearby), category: categorizeNotice(title) });
    if (items.length >= source.limit) break;
  }
  return items;
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'StarVoyage-Notice-Reader/1.0', Accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('notice source unavailable');
  return response.text();
}

export function summarizeNotice(html, title) {
  const article = String(html || '').match(/<(?:div|article)\b[^>]*class=["'][^"']*(?:wp_articlecontent|article-content|entry-content)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|article)>/i)?.[1];
  const text = cleanText(article || html);
  const withoutTitle = text.replace(title, ' ');
  const sentences = withoutTitle.split(/(?<=[。！？；])/).map((part) => part.trim()).filter((part) => part.length >= 30 && !/版权所有|桂ICP备|导航|学校简介|机构设置/.test(part));
  const summary = sentences.slice(0, 2).join('').slice(0, 190);
  if (summary) return `${summary}${sentences.slice(0, 2).join('').length > 190 ? '…' : ''}`;
  return `学校发布《${title}》，点击查看通知详情、时间安排及相关要求。`;
}

async function enrich(item) {
  try {
    const html = await fetchText(item.url);
    return { ...item, summary: summarizeNotice(html, item.title) };
  } catch {
    return { ...item, summary: `学校发布《${item.title}》，点击查看通知详情、时间安排及相关要求。` };
  }
}

async function refresh() {
  const lists = await Promise.all(SOURCES.map(async (source) => {
    try { return parseNoticeList(await fetchText(source.url), source); } catch { return []; }
  }));
  const items = lists.flat().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  if (!items.length) throw new Error('empty notices');
  const enriched = await Promise.all(items.map(enrich));
  cache = { updatedAt: Date.now(), items: enriched, stale: false, error: '' };
  return cache;
}

export async function getNotices(force = false) {
  const age = Date.now() - cache.updatedAt;
  if (cache.updatedAt && ((!force && age < CACHE_TIME) || (force && age < FORCE_COOLDOWN))) return cache;
  if (!pending) pending = refresh().catch(() => {
    if (cache.items.length) return { ...cache, stale: true, error: '官网暂时无法连接，当前显示上次更新的通知' };
    return { updatedAt: 0, items: [], stale: true, error: '暂时无法读取学校官网通知，请稍后重试' };
  }).finally(() => { pending = null; });
  return pending;
}