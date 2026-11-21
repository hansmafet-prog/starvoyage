import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePlan, parseCourses } from '../src/planner.js';
import { sampleProfile } from '../src/sample-data.js';

test('parseCourses 支持常见分隔符、去空格和去重', () => {
  assert.deepEqual(
    parseCourses(' 高等数学、数据结构, 大学英语，数据库；程序设计\n数据结构 / 操作系统 '),
    ['高等数学', '数据结构', '大学英语', '数据库', '程序设计', '操作系统']
  );
});

test('示例数据可以生成完整三阶段规划', () => {
  const plan = generatePlan(sampleProfile);
  assert.equal(plan.profile.major, '计算机科学与技术');
  assert.equal(plan.goalLabel, '就业');
  assert.equal(plan.phases.length, 3);
  assert.deepEqual(plan.phases.map((phase) => phase.period), ['第 1–2 周', '第 3–6 周', '第 7–12 周']);
  assert.equal(plan.analysis.length, 3);
  assert.equal(plan.nextSteps.length, 4);
  assert.ok(plan.phases.every((phase) => phase.tasks.length === 3 && phase.outcome));
});

test('明确描述的薄弱课程排在优先级首位', () => {
  const plan = generatePlan(sampleProfile);
  assert.equal(plan.priorities[0].name, '数据结构');
  assert.equal(plan.priorities[0].level, '优先攻坚');
  assert.match(plan.priorities[0].reason, /困难/);
});

test('周时间分配完整且各阶段投入为正数', () => {
  const plan = generatePlan(sampleProfile);
  assert.equal(plan.weeklyRhythm.length, 3);
  assert.equal(plan.weeklyRhythm.reduce((sum, item) => sum + item.hours, 0), 12);
  assert.deepEqual(plan.weeklyRhythm.map((item) => item.percent), [60, 25, 15]);
  assert.ok(plan.priorities.every((item) => item.weeklyHours > 0));
});

test('时间较少时收敛优先课程数量', () => {
  const plan = generatePlan({ ...sampleProfile, weeklyHours: 2 });
  assert.equal(plan.priorities.length, 1);
  assert.match(plan.analysis[2].content, /时间较紧张/);
});

test('不同目标生成对应的行动建议', () => {
  const postgraduate = generatePlan({ ...sampleProfile, goal: '升学' });
  const competition = generatePlan({ ...sampleProfile, goal: '竞赛' });
  assert.match(postgraduate.phases[0].tasks[1], /目标院校/);
  assert.match(competition.phases[0].tasks[1], /竞赛/);
});

test('未填写课程时使用可扩展的默认课程', () => {
  const plan = generatePlan({ ...sampleProfile, courses: '' });
  assert.deepEqual(plan.courses, ['专业核心课']);
  assert.equal(plan.priorities.length, 1);
});

test('所有目标方向均可生成有效规划', () => {
  for (const goal of ['升学', '就业', '竞赛', '转专业', '证书']) {
    const plan = generatePlan({ ...sampleProfile, goal });
    assert.equal(plan.profile.goal, goal);
    assert.ok(plan.priorities.length > 0);
    assert.ok(plan.nextSteps.every(Boolean));
  }
});