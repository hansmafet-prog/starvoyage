import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDifyPlan } from '../src/plan-normalizer.js';
import { generatePlan } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';

test('非对象规划明确拒绝，空对象使用完整本地规则结构容错', () => {
  for (const value of [null, undefined, [], 'text', 42]) {
    assert.throws(() => normalizeDifyPlan(value, sampleProfile), /不是有效对象/);
  }
  const base = generatePlan(sampleProfile);
  const result = normalizeDifyPlan({}, sampleProfile);
  assert.deepEqual(result.profile, base.profile);
  assert.deepEqual(result.analysis, base.analysis);
  assert.deepEqual(result.priorities, base.priorities);
  assert.deepEqual(result.phases, base.phases);
  assert.deepEqual(result.nextSteps, base.nextSteps);
  assert.equal(result.weekly_template, null);
  assert.deepEqual(result.risks, []);
});

test('完整 Dify 字段支持分析数组、优先级别名、对象任务、周模板和风险列表', () => {
  const result = normalizeDifyPlan({
    analysis: [
      '课程基础需要巩固',
      { title: '目标差距', label: '重点', content: '项目实践不足' },
      { summary: '每周时间充足' },
      { description: '' },
      null
    ],
    priorities: [
      '数据结构',
      { course: '大学英语', weekly_hours: '3', priority: '重点推进', analysis: '阅读不稳定', suggestion: '每天精读' }
    ],
    phases: [
      { weeks: '第1-2周', focus: '补基础', tasks: [{ text: '知识诊断' }, { task: '基础练习' }, { content: '固定时段' }], outcome: '差距清单' },
      { period: '第3-6周', title: '项目实践', tasks: [{ title: '完成项目' }, '每周复盘'], deliverable: '可展示项目' },
      { weeks: '第7-12周', focus: '综合应用', tasks: ['模拟面试'] }
    ],
    weekly_template: { 工作日: '每天1小时', 周末: '项目实践' },
    risks: [{ text: '任务过多' }, { task: '避免熬夜' }, { content: '及时复盘' }, { title: '保留休息' }],
    nextSteps: ['第一步', '第二步', '第三步', '第四步']
  }, sampleProfile);

  assert.equal(result.profile.major, sampleProfile.major);
  assert.deepEqual(result.analysis.map((item) => item.content), ['课程基础需要巩固', '项目实践不足', '每周时间充足']);
  assert.equal(result.analysis[1].label, '重点');
  assert.equal(result.priorities[0].name, '数据结构');
  assert.equal(result.priorities[1].name, '大学英语');
  assert.equal(result.priorities[1].weeklyHours, 3);
  assert.equal(result.priorities[1].level, '重点推进');
  assert.equal(result.priorities[1].reason, '阅读不稳定');
  assert.equal(result.priorities[1].action, '每天精读');
  assert.deepEqual(result.phases[0].tasks, ['知识诊断', '基础练习', '固定时段']);
  assert.equal(result.phases[1].period, '第3-6周');
  assert.equal(result.phases[1].focus, '项目实践');
  assert.equal(result.phases[1].outcome, '可展示项目');
  assert.deepEqual(result.weekly_template, { 工作日: '每天1小时', 周末: '项目实践' });
  assert.deepEqual(result.risks, ['任务过多', '避免熬夜', '及时复盘', '保留休息']);
  assert.deepEqual(result.nextSteps, ['第一步', '第二步', '第三步', '第四步']);
});

test('分析对象、字符串任务和 weeklyTemplate 别名均可规范化', () => {
  const base = generatePlan(sampleProfile);
  const result = normalizeDifyPlan({
    analysis: { current_situation: '当前数学基础薄弱', title: '' },
    priorities: [{ title: '高等数学', hours: 'invalid', level: '', reason: '', action: '' }],
    phases: [
      { period: '第1周', title: '诊断', tasks: '完成一次摸底', deliverable: '诊断记录' },
      { focus: '', tasks: [''] },
      null
    ],
    weeklyTemplate: ['晨间英语', '晚间数学'],
    risks: '不要同时开启过多任务',
    nextSteps: ['数量不足']
  }, sampleProfile);

  assert.deepEqual(result.analysis, [{ title: '现状与目标分析', label: 'AI 分析', content: '当前数学基础薄弱' }]);
  assert.equal(result.priorities[0].name, '高等数学');
  assert.equal(result.priorities[0].weeklyHours, base.priorities[0].weeklyHours);
  assert.equal(result.priorities[0].level, base.priorities[0].level);
  assert.equal(result.priorities[0].reason, base.priorities[0].reason);
  assert.equal(result.priorities[0].action, base.priorities[0].action);
  assert.equal(result.phases.length, 2);
  assert.deepEqual(result.phases[0].tasks, ['完成一次摸底']);
  assert.equal(result.phases[0].outcome, '诊断记录');
  assert.deepEqual(result.phases[1].tasks, base.phases[1].tasks);
  assert.equal(result.phases[1].focus, base.phases[1].focus);
  assert.deepEqual(result.weekly_template, ['晨间英语', '晚间数学']);
  assert.deepEqual(result.risks, ['不要同时开启过多任务']);
  assert.deepEqual(result.nextSteps, base.nextSteps);
});

test('空数组和无效数组项回退到对应规则内容而不是产生空白页面', () => {
  const base = generatePlan(sampleProfile);
  const result = normalizeDifyPlan({
    analysis: [null, {}, { content: '' }],
    priorities: [null, 42],
    phases: [null, 'invalid'],
    risks: [null, 42, {}, { text: '' }],
    nextSteps: 'not-an-array'
  }, sampleProfile);
  assert.deepEqual(result.analysis, base.analysis);
  assert.deepEqual(result.priorities, base.priorities);
  assert.deepEqual(result.phases, base.phases);
  assert.deepEqual(result.risks, []);
  assert.deepEqual(result.nextSteps, base.nextSteps);
});

test('空优先级数组回退，更多阶段复用最后阶段的安全默认结构', () => {
  const base = generatePlan(sampleProfile);
  const emptyPriorities = normalizeDifyPlan({ priorities: [], phases: [] }, sampleProfile);
  assert.deepEqual(emptyPriorities.priorities, base.priorities);
  assert.deepEqual(emptyPriorities.phases, base.phases);

  const result = normalizeDifyPlan({
    analysis: { description: '描述形式分析' },
    priorities: [{ name: '新课程', weeklyHours: 2 }],
    phases: [
      { weeks: '第1周', focus: '一', tasks: ['任务一'] },
      { weeks: '第2周', focus: '二', tasks: ['任务二'] },
      { weeks: '第3周', focus: '三', tasks: ['任务三'] },
      { weeks: '第4周', focus: '四', tasks: ['任务四'] }
    ]
  }, sampleProfile);
  assert.equal(result.analysis[0].content, '描述形式分析');
  assert.equal(result.priorities[0].weeklyHours, 2);
  assert.equal(result.phases.length, 4);
  assert.equal(result.phases[3].weeks, '第4周');
  assert.equal(result.phases[3].outcome, base.phases[2].outcome);
});