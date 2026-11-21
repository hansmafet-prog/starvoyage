import test from 'node:test';
import assert from 'node:assert/strict';
import { extractCourses } from '../src/course-parser.js';

test('从课程标签、编号、课程代码和课表表格中提取课程名', () => {
  const input = [
    '课程名称 学分 学时',
    'MATH101 高等数学 4 64',
    '数据结构 3 48 必修',
    '3. 操作系统',
    '一、大学英语',
    '课程名称：数据库原理'
  ].join('\r\n');
  assert.deepEqual(extractCourses(input), ['高等数学', '数据结构', '操作系统', '大学英语', '数据库原理']);
});

test('支持一行一课和常见分隔符，并识别更多专业的课程', () => {
  const input = '线性代数、大学语文，中国近现代史纲要；思想道德与法治，人工智能\n机器学习\n形势与政策';
  assert.deepEqual(extractCourses(input), ['线性代数', '大学语文', '中国近现代史纲要', '思想道德与法治', '人工智能', '机器学习', '形势与政策']);
});

test('课程名清理后去重并去除末尾课程属性与标点', () => {
  const input = '数据结构\n数据结构必修\n课程名称：数据结构\n大学英语选修；';
  assert.deepEqual(extractCourses(input), ['数据结构', '大学英语']);
});

test('忽略表头、学期、教育分类和无课程内容的文本', () => {
  const input = '课程名称 学分 学时\n第一学期\n专业教育\n必修 选修\n12345 !!! abc';
  assert.deepEqual(extractCourses(input), []);
  assert.deepEqual(extractCourses(''), []);
  assert.deepEqual(extractCourses(null), []);
  assert.deepEqual(extractCourses(undefined), []);
});

test('拒绝过长课程名且最多返回 20 门不重复课程', () => {
  const input = Array.from({ length: 25 }, (_, index) => `课程名称：专业课程${index}`).join('\n');
  const result = extractCourses(input);
  assert.equal(result.length, 20);
  assert.deepEqual(result.slice(0, 3), ['专业课程0', '专业课程1', '专业课程2']);
  assert.equal(new Set(result).size, 20);
  assert.deepEqual(extractCourses(`高等数学${'导论'.repeat(20)}`), []);
});