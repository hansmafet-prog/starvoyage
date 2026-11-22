import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDocxSchedule, parseScheduleText, documentXmlToText, documentXmlToTables } from '../src/server/docx-parser.js';

const DOCX_BASE64 = 'UEsDBBQAAAAIALxhdl3UGw97EQIAANMEAAARAAAAd29yZC9kb2N1bWVudC54bWytVM1u2kAQfpVVTnCw2F0DxRZFaqXeKyUvkIQqqpQfC9GiXhDiBDhpgjBJoLQOUYWRKovQJKqhNHkZ79o+8QrVemtqaFylUn2Y1ezON983M97NluT8wfabvVf7xVy2JG8d5N+xVWGmwEwxR/tV+unM0W6JeeIYTdqokM8GMQfEHDia7o7u3P4whiFOCRjitG2pxBzQnh7PJhia2YJvldXEZHLjTI35rMvAgJgDr3M5n3XpreqO2twFttWyre5il7vAOTY5cuPF+gZEDEuOv81nXbj4ADFa5OQonM/R9Ac1Fbd2/YXL2ub2pe/tFF7n15XNfVCS327uPl3DawkfF5wrgfsbquTouU57um1VfjFEBUwPlwMSCw0hJUrOthrkqBaVC0UdeF/OHbNO21fEHDwPonwEFpOp9JPQTgyVUZo0h3EQQwJ2G1UAMzKEApTkJIwDtzGmY51e9MnhFCD0DEEEeFNpu0OsQBoz/M9w1bE7MsOcnDIT5hTLCP8LJwZkdmFb9ah6Se0DPb2ilY/O9xvbek9PJ/S6HSLkCqSlsnEZiVyDJCDIRCBJFqGAkYxWRdj3fcdoJkUsIghob+ze1cO5MmVpKVN8GUCaQ3J/RibXjxy5+peRp/7vyFNC2q88ySpHaRmmHj3yP4fgz9/+0XKrX8MCeO/hioBMtACvU/M01dPUB/vFFnZpE8GLlQg9Yz8BUEsBAhQAFAAAAAgAvGF2XdQbD3sRAgAA0wQAABEAAAAAAAAAAAAAAIABAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAAEACAAAAAA==';
const MISSING_DOCUMENT_BASE64 = 'UEsDBBQAAAAAALxhdl0rhCYSBAAAAAQAAAAOAAAAd29yZC9vdGhlci54bWw8eC8+UEsBAhQAFAAAAAAAvGF2XSuEJhIEAAAABAAAAA4AAAAAAAAAAAAAAIABAAAAAHdvcmQvb3RoZXIueG1sUEsFBgAAAAABAAEAPAAAADAAAAAAAA==';
const fixture = () => Buffer.from(DOCX_BASE64, 'base64');

test('DOCX 表格解析保留合并表头、课程、星期、地点、教师和多周次', () => {
  const result = parseDocxSchedule(fixture());
  assert.equal(result.metadata.学院, '测试学院');
  assert.equal(result.metadata.专业, '测试专业');
  assert.equal(result.metadata.学年学期, '2025-2026下学期');
  assert.deepEqual(result.courses, ['高等数学B1', '大学英语1', '创新思维与方法', '大学体育1']);
  assert.equal(result.entries.length, 6);
  const math = result.entries.find((entry) => entry.name === '高等数学B1');
  assert.deepEqual(math, {
    name: '高等数学B1', code: '1234567', weeks: '1~16周', time: '1-2节 08:00-09:40',
    day: '星期一', period: '1', location: '花江校区 11A101', teacher: '测试教师'
  });
  const innovation = result.entries.filter((entry) => entry.name === '创新思维与方法');
  assert.deepEqual(innovation.map((entry) => entry.weeks), ['12~13周', '8~9周']);
  assert.equal(innovation[1].day, '星期二');
  assert.equal(innovation[1].location, '信科432310');
  assert.equal(innovation[1].teacher, '周志平');
  assert.equal(result.entries.filter((entry) => entry.name === '高等数学B1').length, 2);
  const sport = result.entries.find((entry) => entry.name === '大学体育1');
  assert.equal(sport.location, '');
  assert.equal(sport.teacher, '陈锋锋');
  assert.ok(!result.rawText.includes('<w:'));
});

test('XML 转换支持单元格合并、换行与命名/数字实体', () => {
  const xml = '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p>A&amp;B</w:p></w:tc><w:tc><w:p>C</w:p></w:tc></w:tr></w:tbl>';
  assert.deepEqual(documentXmlToTables(xml), [[['A&B', 'A&B', 'C']]]);
  const text = documentXmlToText('<w:p><w:r><w:t>A&amp;B&#x21;&#33;&nbsp;C</w:t></w:r><w:br/></w:p>');
  assert.ok(text.includes('A&B!! C'));
});

test('纯文本课表支持回退、课程名清理、地点识别和重复安排去重', () => {
  const text = [
    '01、软件工程 7654321(2~8周) (3-4节 10:00-11:40) 花江校区 11A103',
    '软件工程 7654321(2~8周) (3-4节 10:00-11:40) 花江校区 11A103'
  ].join('\n');
  const result = parseScheduleText(text);
  assert.deepEqual(result.courses, ['软件工程']);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].day, '');
  assert.equal(result.entries[0].period, '3');
  assert.equal(result.entries[0].teacher, '');
  assert.equal(result.entries[0].location, '花江校区 11A103');
  assert.deepEqual(parseScheduleText('没有课程内容的文本').entries, []);
});

test('非 DOCX、缺少正文、非法本地头和不支持压缩方式均被拒绝', () => {
  assert.throws(() => parseDocxSchedule(Buffer.from('not a docx')), /文件不是有效的 DOCX/);
  assert.throws(() => parseDocxSchedule(Buffer.from(MISSING_DOCUMENT_BASE64, 'base64')), /DOCX 缺少正文内容/);
  const badLocalHeader = fixture();
  badLocalHeader[0] = 0;
  assert.throws(() => parseDocxSchedule(badLocalHeader), /文件不是有效的 DOCX/);
  const unsupported = fixture();
  unsupported.writeUInt16LE(1, 8);
  const central = unsupported.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  unsupported.writeUInt16LE(1, central + 10);
  assert.throws(() => parseDocxSchedule(unsupported), /不支持的压缩方式/);
});

test('DOCX 正文尺寸超限、内容截断和解压损坏均有明确错误', () => {
  const oversized = fixture();
  const central = oversized.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  oversized.writeUInt32LE(21 * 1024 * 1024, central + 24);
  assert.throws(() => parseDocxSchedule(oversized), /DOCX 正文过大/);
  assert.throws(() => parseDocxSchedule(fixture().subarray(0, 30)), /DOCX ZIP 目录无效|文件不是有效的 DOCX/);
  const corrupted = fixture();
  corrupted[45] ^= 0xff;
  assert.throws(() => parseDocxSchedule(corrupted), /DOCX/);
});