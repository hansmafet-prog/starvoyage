import { inflateRawSync } from 'node:zlib';

function readUInt32(buffer, offset) {
  return buffer.readUInt32LE(offset);
}

function readUInt16(buffer, offset) {
  return buffer.readUInt16LE(offset);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65557);
  for (let index = buffer.length - 22; index >= minimum; index -= 1) {
    if (readUInt32(buffer, index) === 0x06054b50) return index;
  }
  return -1;
}

function findZipEntry(buffer, target) {
  const end = findEndOfCentralDirectory(buffer);
  if (end < 0) throw new Error('DOCX ZIP 目录无效');
  const entries = readUInt16(buffer, end + 10);
  let offset = readUInt32(buffer, end + 16);
  for (let index = 0; index < entries && offset + 46 <= buffer.length; index += 1) {
    if (readUInt32(buffer, offset) !== 0x02014b50) break;
    const method = readUInt16(buffer, offset + 10);
    const crc32 = readUInt32(buffer, offset + 16);
    const compressedSize = readUInt32(buffer, offset + 20);
    const uncompressedSize = readUInt32(buffer, offset + 24);
    const nameLength = readUInt16(buffer, offset + 28);
    const extraLength = readUInt16(buffer, offset + 30);
    const commentLength = readUInt16(buffer, offset + 32);
    const localOffset = readUInt32(buffer, offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    if (name === target) return { method, crc32, compressedSize, uncompressedSize, localOffset };
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function extractDocumentXml(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || readUInt32(buffer, 0) !== 0x04034b50) throw new Error('文件不是有效的 DOCX');
  const entry = findZipEntry(buffer, 'word/document.xml');
  if (!entry) throw new Error('DOCX 缺少正文内容');
  if (entry.uncompressedSize > 20 * 1024 * 1024 || entry.compressedSize > 10 * 1024 * 1024) throw new Error('DOCX 正文过大');
  const offset = entry.localOffset;
  if (offset + 30 > buffer.length || readUInt32(buffer, offset) !== 0x04034b50) throw new Error('DOCX 本地文件头无效');
  const nameLength = readUInt16(buffer, offset + 26);
  const extraLength = readUInt16(buffer, offset + 28);
  const localName = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
  if (localName !== 'word/document.xml') throw new Error('DOCX 正文文件名不匹配');
  const start = offset + 30 + nameLength + extraLength;
  const compressed = buffer.subarray(start, start + entry.compressedSize);
  if (compressed.length !== entry.compressedSize) throw new Error('DOCX 内容不完整');
  let xml;
  try {
    xml = entry.method === 0 ? compressed : entry.method === 8 ? inflateRawSync(compressed, { maxOutputLength: 20 * 1024 * 1024 }) : null;
  } catch {
    throw new Error('DOCX 正文解压失败');
  }
  if (!xml) throw new Error('DOCX 使用了不支持的压缩方式');
  if (xml.length !== entry.uncompressedSize || crc32(xml) !== entry.crc32) throw new Error('DOCX 正文校验失败');
  return xml.toString('utf8');
}

function decodeEntities(value) {
  const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' };
  return value.replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(\d+);|&#x([0-9a-f]+);/gi, (match, decimal, hex) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return entities[match] || match;
  });
}

function cleanLines(value) {
  return decodeEntities(String(value || '')
    .replace(/<w:tab\b[^>]*\/?>(?:<\/w:tab>)?/g, '\t')
    .replace(/<w:br\b[^>]*\/?>(?:<\/w:br>)?/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function documentXmlToText(xml) {
  return decodeEntities(String(xml || '')
    .replace(/<w:tab\b[^>]*\/?>(?:<\/w:tab>)?/g, '\t')
    .replace(/<w:br\b[^>]*\/?>(?:<\/w:br>)?/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, (value) => value.includes('\t') ? '\t' : ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function documentXmlToTables(xml) {
  const source = String(xml || '');
  return [...source.matchAll(/<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/g)].map((table) =>
    [...table[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((row) =>
      [...row[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].flatMap((cell) => {
        const span = Math.min(7, Math.max(1, Number(cell[0].match(/<w:gridSpan\b[^>]*w:val=["'](\d+)["'][^>]*\/?>/)?.[1] || 1)));
        const text = cleanLines(cell[1]);
        return Array.from({ length: span }, () => text);
      })
    )
  );
}

function extractMetadata(rawText) {
  const metadata = {};
  for (const key of ['年级', '学院', '专业', '班级', '学号', '姓名']) {
    const match = rawText.match(new RegExp(`${key}[：:]\\s*([^\\s|]+)`));
    if (match) metadata[key] = match[1];
  }
  const term = rawText.match(/学生课表\s*[（(]([^）)]+)[）)]/);
  if (term) metadata.学年学期 = term[1].trim();
  return metadata;
}

function cleanCourseName(value) {
  const lines = String(value || '').split('\n').map((line) => line.trim()).filter(Boolean);
  let name = (lines.at(-1) || '').replace(/^[|｜\s]+/, '').replace(/^\d{1,2}[、.]\s*/, '');
  return name.replace(/\s+/g, ' ').trim().slice(0, 60);
}

function courseNameStart(match) {
  const rawName = match[1];
  const newline = rawName.lastIndexOf('\n');
  return match.index + (newline >= 0 ? newline + 1 : 0);
}

function locationAndTeacher(value) {
  const tokens = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!tokens.length) return { location: '', teacher: '' };
  const last = tokens.at(-1);
  const teacherLike = /^[\u4e00-\u9fa5·]{2,6}(?:\/[\u4e00-\u9fa5·]{2,6})*$/.test(last);
  const locationLike = /校区|教学楼|实训|楼|室|馆|场|中心|教室|\d/.test(last);
  const teacher = teacherLike && (tokens.length > 1 || !locationLike) ? tokens.pop() : '';
  return { location: tokens.join(' ').slice(0, 100), teacher: teacher.slice(0, 80) };
}

function parseCourseEntries(text, context = {}) {
  const source = String(text || '');
  const pattern = /([\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9（）()·+\-\s]{0,60}?)\s*(\d{6,10})\s*\(([^)]+?周)\)/g;
  const matches = [...source.matchAll(pattern)];
  const entries = [];
  const seen = new Set();
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const name = cleanCourseName(match[1]);
    if (name.length < 2 || /学生课表|星期[一二三四五六日天]|年级|学院|专业[：:]/.test(name)) continue;
    const code = match[2];
    const end = index + 1 < matches.length ? courseNameStart(matches[index + 1]) : source.length;
    const scheduleSource = `(${match[3]})${source.slice(match.index + match[0].length, Math.max(end, match.index + match[0].length))}`;
    const pairs = [...scheduleSource.matchAll(/\(([^)]+?周)\)\s*\(([^)]+节[^)]*)\)/g)];
    for (let pairIndex = 0; pairIndex < pairs.length; pairIndex += 1) {
      const pair = pairs[pairIndex];
      const detailStart = pair.index + pair[0].length;
      const detailEnd = pairIndex + 1 < pairs.length ? pairs[pairIndex + 1].index : scheduleSource.length;
      const { location, teacher } = locationAndTeacher(scheduleSource.slice(detailStart, detailEnd));
      const weeks = pair[1].trim();
      const time = pair[2].trim();
      const period = context.period || time.match(/^\d{1,2}/)?.[0] || '';
      const entry = { name, code, weeks, time, day: context.day || '', period, location, teacher };
      const key = [name, code, weeks, time, entry.day, location, teacher].join(':');
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(entry);
    }
  }
  return entries;
}

function parseTableEntries(tables) {
  const entries = [];
  const seen = new Set();
  for (const table of tables) {
    for (let headerIndex = 0; headerIndex < table.length; headerIndex += 1) {
      const dayColumns = new Map();
      table[headerIndex].forEach((cell, column) => {
        const day = cell.match(/(?:星期|周)[一二三四五六日天]/)?.[0].replace(/^周/, '星期');
        if (day) dayColumns.set(column, day);
      });
      if (dayColumns.size < 2) continue;
      for (const row of table.slice(headerIndex + 1)) {
        const period = row.find((cell) => /^\d{1,2}$/.test(cell)) || '';
        for (const [column, day] of dayColumns) {
          for (const entry of parseCourseEntries(row[column], { day, period })) {
            const key = [entry.name, entry.code, entry.weeks, entry.time, entry.day, entry.location, entry.teacher].join(':');
            if (seen.has(key)) continue;
            seen.add(key);
            entries.push(entry);
          }
        }
      }
      break;
    }
  }
  return entries;
}

function scheduleResult(rawText, entries) {
  return {
    metadata: extractMetadata(rawText),
    courses: [...new Set(entries.map((entry) => entry.name))],
    entries,
    rawText: rawText.slice(0, 120000)
  };
}

export function parseScheduleText(text) {
  const rawText = String(text || '').trim();
  return scheduleResult(rawText, parseCourseEntries(rawText));
}

export function parseDocxSchedule(buffer) {
  const xml = extractDocumentXml(buffer);
  const rawText = documentXmlToText(xml);
  let entries = parseTableEntries(documentXmlToTables(xml));
  if (!entries.length) entries = parseCourseEntries(rawText);
  return scheduleResult(rawText, entries);
}