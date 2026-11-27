const goalConfigs = {
  升学: {
    keywords: ['数学', '英语', '政治', '专业'],
    shortAction: '初步确定目标院校与专业方向，对照考试科目建立差距清单',
    midAction: '按照考试大纲推进数学、英语和专业课专项训练，保留错题记录',
    stageAction: '完成一次限时综合自测，分析知识漏洞并调整后续复习比重',
    outcome: '形成院校信息表、科目进度表和阶段自测记录',
    next: '查询 2–3 所目标院校的官方招生信息，记录考试科目与参考范围'
  },
  就业: {
    keywords: ['程序', '数据', '算法', '数据库', '网络', '软件', '项目'],
    shortAction: '拆解 3 个真实岗位的任职要求，将所需技能分为已具备、需加强和待学习',
    midAction: '围绕目标岗位完成一个可展示的小项目，每周提交可运行版本',
    stageAction: '整理项目说明与简历素材，进行一次模拟面试和完整作品复盘',
    outcome: '形成岗位能力清单、项目成果和面试问题记录',
    next: '选择 3 个真实岗位，提取重复出现的技能要求并标记自己的差距'
  },
  竞赛: {
    keywords: ['数学', '程序', '算法', '数据', '英语', '建模'],
    shortAction: '选择一项与专业基础匹配的竞赛，拆解赛题要求、评分标准和关键时间点',
    midAction: '完成核心方案或原型，每周安排一次限时训练并复盘失分点',
    stageAction: '完成一次模拟赛或完整作品演练，整理展示材料和问题清单',
    outcome: '形成赛题拆解表、阶段作品和模拟演练记录',
    next: '确认一项目标竞赛及其时间节点，找到评分标准或往年优秀案例'
  },
  转专业: {
    keywords: ['数学', '英语', '专业', '程序', '基础'],
    shortAction: '核对学校最新转专业政策，列出成绩、课程和考核方式等硬性要求',
    midAction: '针对目标专业的基础课程开展学习与练习，同时保持当前课程成绩',
    stageAction: '进行一次目标专业考核模拟，整理个人陈述和转专业申请材料',
    outcome: '形成政策要求清单、课程补修记录和申请材料初稿',
    next: '向学院教务或辅导员确认最新政策，把硬性条件逐项记录下来'
  },
  证书: {
    keywords: ['英语', '程序', '数据', '网络', '会计', '数学'],
    shortAction: '确认目标证书的考试大纲、报名时间和题型，完成一次基础摸底',
    midAction: '按照知识模块进行专项练习，每周整理错题并回顾高频考点',
    stageAction: '完成至少一次限时模拟，针对薄弱题型进行最后一轮集中突破',
    outcome: '形成备考进度表、错题集和模拟成绩变化记录',
    next: '找到目标证书的官方考试大纲，用一次摸底练习确定当前起点'
  }
};

const weaknessPattern = /薄弱|较弱|不熟|不够|困难|吃力|不及格|挂科|补考|基础差|缺乏|不会|不熟练|混淆/;

function customGoalConfig(goal) {
  return {
    keywords: ['数学', '英语', '程序', '数据', '算法', '数据库', '网络', '软件', '项目', '物理', '电路'],
    shortAction: `把“${goal}”拆成可衡量的成果与验收标准，对照当前课程找出差距`,
    midAction: `围绕“${goal}”安排专项练习和真实任务，每周记录可验证的进展`,
    stageAction: `围绕“${goal}”完成一次综合检验，整理成果并复盘下一阶段`,
    outcome: `形成与“${goal}”对应的成果记录、练习证据和复盘结论`,
    next: `把“${goal}”写成一个有完成标准和截止时间的里程碑`
  };
}

export function parseCourses(value) {
  const seen = new Set();
  return String(value || '')
    .split(/[,，、;；\n/]+/)
    .map((course) => course.trim())
    .filter((course) => {
      if (!course || seen.has(course)) return false;
      seen.add(course);
      return true;
    })
    .slice(0, 8);
}

function getCourseSituation(course, performance) {
  const clause = performance.split(/[。；;，,\n]/).find((item) => item.includes(course)) || '';
  const scoreMatch = clause.match(/(\d{1,3})(?:\.\d+)?\s*分?/);
  const score = scoreMatch ? Number(scoreMatch[1]) : null;
  return { mentioned: Boolean(clause), weak: weaknessPattern.test(clause) || (score !== null && score < 60), score };
}

function buildPriorities(courses, performance, goal, hours, config) {
  const ranked = courses.map((course, index) => {
    const situation = getCourseSituation(course, performance);
    const relevant = config.keywords.some((keyword) => course.includes(keyword));
    const score = (situation.weak ? 5 : 0) + (relevant ? 3 : 0) + (situation.mentioned ? 1 : 0) - index * 0.1;
    return { course, index, relevant, ...situation, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const count = Math.min(ranked.length, hours < 3 ? 1 : hours < 6 ? 2 : 3);
  const selected = ranked.slice(0, count);
  const weights = [0.5, 0.3, 0.2];
  const courseBudget = Math.max(0.5, Math.round(hours * 0.6 * 2) / 2);
  return selected.map((item, index) => {
    const weeklyHours = Math.max(0.5, Math.round(courseBudget * weights[index] * 2) / 2);
    let reason = '这是当前课程体系中的重要组成，建议先建立稳定的学习节奏。';
    if (item.weak) reason = '你在现状描述中提到了这门课的困难，优先补齐基础能减少后续学习的阻力。';
    else if (item.relevant) reason = `这门课与“${goal}”目标所需能力关联较高，适合作为本阶段的主攻内容。`;
    return {
      name: item.course,
      level: index === 0 ? '优先攻坚' : index === 1 ? '重点推进' : '稳步巩固',
      weeklyHours,
      reason,
      action: item.weak ? '回顾核心概念，完成基础题并记录错因' : '整理知识框架，通过练习或小任务检验应用能力'
    };
  });
}

function buildAnalysis(profile, courses, priorities, config) {
  const hours = profile.weeklyHours;
  const weakness = priorities.find((item) => item.level === '优先攻坚');
  let timeText = `每周约 ${hours} 小时可用于课外提升，建议采用“课程 60% + 目标 25% + 复盘 15%”的分配方式。`;
  if (hours < 6) timeText = `每周约 ${hours} 小时，时间较紧张。应减少并行任务，先保证一门重点课程和一个目标动作持续推进。`;
  else if (hours >= 20) timeText = `每周约 ${hours} 小时，时间较充裕。可以增加练习与项目投入，但仍要保留复盘和休息时间，避免长时间低效学习。`;
  return [
    { title: '课程基础', label: '现状', content: `本阶段关注 ${courses.slice(0, 4).join('、')}。从描述看，建议先以“${weakness.name}”为切入口，用可验证的练习补齐关键基础。` },
    { title: `${profile.goal}目标`, label: '方向', content: config.shortAction + '。先把目标转成具体标准，再决定学习内容。' },
    { title: '时间节奏', label: '资源', content: timeText }
  ];
}

function buildPhases(profile, priorities, config) {
  const first = priorities[0].name;
  return [
    {
      period: '第 1–2 周', title: '校准与补基础', focus: '把问题看清楚，把节奏建立起来',
      tasks: [`梳理${first}的知识框架，通过基础练习定位具体薄弱点`, config.shortAction, '固定每周学习时段，建立简单的任务与复盘记录'],
      outcome: '一份差距清单、一张每周时间表、一个可追踪的学习记录'
    },
    {
      period: '第 3–6 周', title: '专项突破', focus: '围绕优先课程与目标集中投入',
      tasks: [`持续推进${priorities.map((item) => item.name).slice(0, 2).join('、')}的专项练习`, config.midAction, '每两周检查一次完成度，对未完成任务缩减范围而非简单顺延'],
      outcome: '课程练习记录、可展示的阶段成果、每两周一次的复盘结论'
    },
    {
      period: '第 7–12 周', title: '综合应用与复盘', focus: '用真实任务检验学习效果',
      tasks: ['通过综合练习、项目或模拟考核检验前期学习成果', config.stageAction, '汇总成果与不足，确定下一轮 12 周需要保留和调整的策略'],
      outcome: config.outcome
    }
  ];
}

function buildWeeklyTemplate(priorities, goal, scheduleSlots) {
  const first = priorities[0]?.name || '专业核心课';
  const second = priorities[1]?.name || first;
  const base = {
    monday: `${first}核心框架整理 + 当日作业清零`,
    tuesday: `${second}薄弱专项突破（30–45分钟专注）`,
    wednesday: `课后及时消化笔记 + 错题归因`,
    thursday: `围绕「${goal}」开展专项练习或项目实践`,
    friday: `知识梳理与阶段小测，查漏补缺`,
    saturday: `整块时间：专题攻坚或模拟训练`,
    sunday: `周复盘 + 下周航线校准 + 休息充电`
  };
  if (!scheduleSlots?.hasEntries || !scheduleSlots.byDay) return base;
  const result = {};
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) {
    const classes = scheduleSlots.byDay[day] || [];
    if (classes.length >= 3) {
      result[day] = `满课日（${classes.slice(0, 2).map((c) => c.name).join('、')}等${classes.length}节）：仅安排 30 分钟轻复盘与作业清零`;
    } else if (classes.length > 0) {
      result[day] = `有课（${classes.map((c) => c.name).slice(0, 2).join('、')}）：课余空档推进 ${first} 练习`;
    } else if (day === 'sunday') {
      result[day] = base.sunday;
    } else {
      result[day] = `全天无课整块时间：优先安排「${goal}」与 ${first} 深度攻坚`;
    }
  }
  return result;
}

export function generatePlan(input) {
  const requestedGoal = String(input.goal || '').trim();
  const goal = requestedGoal || '就业';
  const config = goalConfigs[goal] || customGoalConfig(goal);
  const weeklyHours = Math.min(60, Math.max(1, Number(input.weeklyHours) || 8));
  const courses = parseCourses(input.courses);
  if (!courses.length) courses.push('专业核心课');
  const profile = {
    major: String(input.major || '当前专业').trim(),
    grade: String(input.grade || '当前年级').trim(),
    performance: String(input.performance || '').trim(),
    notes: String(input.notes || '').trim(),
    scheduleSummary: String(input.scheduleSummary || '').trim(),
    goal,
    weeklyHours
  };
  const priorities = buildPriorities(courses, profile.performance, goal, weeklyHours, config);
  const courseTime = Math.round(weeklyHours * 0.6 * 10) / 10;
  const goalTime = Math.round(weeklyHours * 0.25 * 10) / 10;
  const reviewTime = Math.round((weeklyHours - courseTime - goalTime) * 10) / 10;
  return {
    profile,
    courses,
    goalLabel: goal,
    analysis: buildAnalysis(profile, courses, priorities, config),
    priorities,
    phases: buildPhases(profile, priorities, config),
    weekly_template: buildWeeklyTemplate(priorities, goal, input.scheduleSlots),
    weeklyRhythm: [
      { name: '课程攻坚', hours: courseTime, percent: 60, description: '优先课程、基础练习与错题复盘' },
      { name: '目标行动', hours: goalTime, percent: 25, description: `围绕${goal}开展信息调研、练习或项目实践` },
      { name: '周度复盘', hours: reviewTime, percent: 15, description: '检查完成度、记录问题并安排下一周' }
    ],
    nextSteps: [
      `今天先为“${priorities[0].name}”安排一次 30–45 分钟的基础诊断，记录真正不会的内容`,
      config.next,
      '把每周时间写进日程，优先保留课程攻坚与复盘时段',
      '两周后用完成率、练习正确率或阶段作品检查效果，再调整任务量'
    ]
  };
}