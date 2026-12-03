/* ===== 星航 · 内容数据（ curated，离线可用） ===== */
export const INTRO_LINES = [
  { hello: '嗨，我是桂小星。', sub: '桂林电子科技大学 · 学业生涯导航精灵', chips: [] },
  { hello: '这里是「星航」。', sub: '把大学四年，变成一张可以导航的星图：课程、目标、竞赛、复盘，一条航线串起来。', chips: ['AI 生涯顾问', '智能学习规划', '四年路线图', '打卡与复盘'] },
  { hello: '从迷茫到行动，我陪你一步步走。', sub: '直连大模型 API，秒级响应；断网时自动切换本地规则引擎，演示永不掉线。', chips: [] }
];

export const QUICK_ASKS = [
  '大一该为保研做哪些准备？',
  '考研和就业怎么权衡？',
  '蓝桥杯和Challenge Cup（挑战杯）值得参加吗？',
  '英语四级一次过的复习安排',
  '想转自动化/机器人方向，现在该补什么？',
  'C语言指针总是学不明白怎么办？'
];

export const EXPLORE_TOPICS = [
  { id: 'salary', label: '薪资回报', hint: '起薪、城市差异与增长' },
  { id: 'roles', label: '岗位类型', hint: '可进入的岗位与行业' },
  { id: 'outlook', label: '发展前景', hint: '三到五年的成长路径' },
  { id: 'skills', label: '能力要求', hint: '现在需要补齐什么' },
  { id: 'rhythm', label: '工作节奏', hint: '加班、出差与稳定性' },
  { id: 'security', label: '风险门槛', hint: '竞争、学历与替代风险' }
];

export const DIRECTION_INTERESTS = [
  { id: 'love', label: '很感兴趣', hint: '愿意作为首选方向' },
  { id: 'try', label: '愿意尝试', hint: '想通过项目或实习验证' },
  { id: 'know', label: '想先了解', hint: '还在收集信息' },
  { id: 'no', label: '暂不考虑', hint: '目前与我不太合适' }
];

export const DIRECTIONS = [
  { id: 'job', name: '直接就业', icon: '💼', color: '#2dd4bf',
    bars: { 薪资起点: 78, 准备周期: 55, 竞争强度: 70, 长期天花板: 66 },
    pros: ['大三实习转正机会多', '经济独立早', '工程能力成长快'],
    cons: ['学历门槛部分岗位受限', '起薪天花板低于研发岗'],
    fit: '喜欢动手做项目、想早进产业的同学',
    ask: '我想本科毕业直接就业，从现在到秋招应该怎么规划？',
    topics: {
      salary: '起薪区间、城市差异、三年涨幅，以及加班、补贴和年终构成',
      roles: '研发、测试、运维、产品、售前与外包岗位的边界和上升空间',
      outlook: '技术专家、技术管理、转产品，或积累经验后回广西发展的路径',
      skills: '项目深度、实习转正、工程规范、算法基础和沟通协作',
      rhythm: '交付周期、加班强度、出差频率和团队工作方式',
      security: '学历门槛、行业周期、岗位替代性和裁员风险'
    } },
  { id: 'grad', name: '国内读研', icon: '🎓', color: '#8b5cf6',
    bars: { 薪资起点: 85, 准备周期: 88, 竞争强度: 86, 长期天花板: 88 },
    pros: ['研发岗敲门砖', '保研/考研双通道', '校友与导师资源'],
    cons: ['时间成本2-3年', '考研不确定性高'],
    fit: '成绩中上、想进研发/算法岗的同学',
    ask: '我想国内读研，保研和考研两条线分别怎么准备？',
    topics: {
      salary: '硕士起薪、研发岗溢价、奖学金，以及两到三年时间成本',
      roles: '算法、研发、研究院、研究所和国企技术岗的学历要求',
      outlook: '科研深造、技术专家、读博或进入产业研发的长期路径',
      skills: '绩点、数学与专业基础、科研经历、论文和竞赛成果',
      rhythm: '保研准备、考研复习、实验室任务和课程压力的叠加',
      security: '保研名额、考研报录比、调剂不确定性和导师匹配风险'
    } },
  { id: 'civil', name: '考公考编', icon: '🏛️', color: '#fbbf24',
    bars: { 薪资起点: 60, 准备周期: 72, 竞争强度: 92, 长期天花板: 62 },
    pros: ['稳定、保障完善', '应届身份优势大', '广西本地岗位多'],
    cons: ['竞争比极高', '专业对口岗位有限'],
    fit: '追求稳定、愿意回广西发展的同学',
    ask: '建环/自动化类考公有哪些对口岗位？什么时候开始准备？',
    topics: {
      salary: '到手收入、公积金、地区差异、绩效和长期保障',
      roles: '国考、区考、选调生、事业单位和三支一扶的区别',
      outlook: '职级晋升、专业岗位、基层锻炼和跨地区发展空间',
      skills: '行测、申论、面试、党员与学生干部经历、专业匹配',
      rhythm: '备考周期、岗位作息、基层工作强度和异地调动',
      security: '专业目录、报录比、应届身份时限和政审要求'
    } },
  { id: 'abroad', name: '出国深造', icon: '🌏', color: '#38bdf8',
    bars: { 薪资起点: 82, 准备周期: 80, 竞争强度: 64, 长期天花板: 84 },
    pros: ['视野与语言提升', '申请制不确定性低于考研', '部分项目1年制'],
    cons: ['费用高', '需早规划语言与GPA'],
    fit: '家庭可支持、GPA 较好的同学',
    ask: '出国读研需要什么时候考雅思？GPA 和软背景怎么攒？',
    topics: {
      salary: '海外与回国薪资、生活成本、汇率、奖学金和投入回收周期',
      roles: '海外就业、回国研发、外企、科研深造和跨文化岗位',
      outlook: '国际视野、语言能力、学历认可度和长期流动机会',
      skills: 'GPA、雅思、科研项目、推荐信、文书和海外经历',
      rhythm: '申请轮次、语言考试、签证、住宿和跨时区适应',
      security: '费用、签证政策、院校认可度、专业限制和家庭支持'
    } },
  { id: 'startup', name: '创业/自由职业', icon: '🚀', color: '#fb7185',
    bars: { 薪资起点: 40, 准备周期: 60, 竞争强度: 80, 长期天花板: 95 },
    pros: ['上限极高', '大学试错成本最低', '竞赛与孵化器资源'],
    cons: ['失败率高', '收入不稳定'],
    fit: '有项目有想法、抗压力强的同学',
    ask: '大学生创业有哪些学校扶持和比赛渠道？怎么低成本验证想法？',
    topics: {
      salary: '短期现金流、项目收入、股权价值和失败后的机会成本',
      roles: '独立开发者、自由职业、工作室、公司创业和校内项目',
      outlook: '持续经营、融资扩张、被收购，或转向就业与读研',
      skills: '用户验证、产品交付、获客销售、财务法务和团队协作',
      rhythm: '项目周期、收入波动、客户沟通和自我管理强度',
      security: '失败率、学业底线、股权协议、知识产权和资金风险'
    } }
];

export const ROADMAP = {
  job: [
    ['大一上', '适应与打底', ['高数/英语不挂科且冲85+', 'C语言打牢指针与内存', '加入1个技术社团', '四级报名并首考']],
    ['大一下', '方向初探', ['做第一个完整小项目（Web/硬件）', '四级过线后冲六级', '了解本专业就业地图', '暑假实习/社会实践初体验']],
    ['大二上', '技能栈成型', ['选定技术栈并系统学习', '蓝桥杯/电子设计竞赛首战', 'GitHub 保持提交节奏', '六级通过']],
    ['大二下', '项目加深', ['课程设计与竞赛作品复用', '开始刷算法题（LeetCode 100+）', '简历第一版', '争取实验室/老师项目']],
    ['大三上', '实习冲刺', ['日常实习投递', '面试八股+项目复盘', '华为ICT大赛等加分赛', '确定就业城市与行业']],
    ['大三下', '秋招预演', ['暑期实习投递（转正通道）', '简历迭代到3版', '模拟面试每周1次', '保底offer策略']],
    ['大四上', '秋招决战', ['9-11月海投+笔试面试', 'offer比较与签约', '毕设选题与就业结合', '违约风险与三方注意']],
    ['大四下', '过渡入职', ['毕设答辩', '入职前技能补齐', '租房/社保/档案常识', '职场第一年目标']]
  ],
  grad: [
    ['大一上', 'GPA 起跑', ['高数/英语冲90+', '了解保研绩点算法', '四级首考', '加入科研兴趣小组']],
    ['大一下', '绩点巩固', ['核心课保持专业前15%', '六级准备', '大创项目立项尝试', '联系导师进实验室旁听']],
    ['大二上', '科研入门', ['大创/老师课题正式参与', '数学建模竞赛首战', '六级通过', '确定保研/考研主线']],
    ['大二下', '成果积累', ['论文/专利/软著尝试', '挑战杯/互联网+组队', '算法或专业课深度补强', '夏令营目标院校清单']],
    ['大三上', '背景冲刺', ['竞赛省奖以上目标', '论文投稿或结题', '夏令营材料（排名/英语/科研）', '考研则启动数学一轮']],
    ['大三下', '夏令营/一轮', ['保研：夏令营海投+预推免', '考研：数学英语一轮完成', '联系目标导师', '9月推免资格确认']],
    ['大四上', '复试/初试', ['保研：9-10月推免系统', '考研：12月初试', '毕设与复试方向结合', '调剂信息预案']],
    ['大四下', '录取过渡', ['复试/调剂', '毕设答辩', '研究生先修课', '导师课题预读']]
  ],
  civil: [
    ['大一上', '身份与资格', ['保持应届身份与党员进程', '四级通过', '了解选调生/国考/区考区别', '学生干部经历开始']],
    ['大一下', '基础积累', ['六级/计算机等级', '入党申请与积极分子', '行测题型初接触', '广西岗位表研究']],
    ['大二上', '能力背书', ['学生干部/社团负责人', '奖学金争取', '申论阅读习惯（半月谈）', '对口岗位专业目录核对']],
    ['大二下', '系统启动', ['行测模块系统学习', '申论每周1篇', '三支一扶/西部计划了解', '党员发展推进']],
    ['大三上', '刷题强化', ['行测刷题5000+', '申论批改反馈', '国考真题模考', '选调生资格自查']],
    ['大三下', '模考冲刺', ['每周全真模考', '岗位报录比分析', '面试题型入门', '考研/就业保底并行']],
    ['大四上', '首战国考', ['10月报名11月笔试', '区考/选调生同步', '面试班或模拟面试', '保底offer不丢']],
    ['大四下', '区考与入职', ['3-4月区考联考', '体检政审材料', '毕设答辩', '入职培训准备']]
  ],
  abroad: [
    ['大一上', 'GPA 与语言', ['GPA 3.5+ 意识', '四级→雅思词汇衔接', '了解申请制时间线', '英语授课课程尝试']],
    ['大一下', '语言启动', ['雅思首考摸底', 'GPA 保持', '海外暑校/交换信息', '推荐人关系建立']],
    ['大二上', '雅思达标', ['雅思6.5目标', '科研/项目软背景', '目标国家与项目清单', '费用与奖学金调研']],
    ['大二下', '背景加深', ['雅思7.0冲刺', '论文/竞赛/实习三选二', '交换学期申请', '文书素材库开始']],
    ['大三上', '申请准备', ['选校定稿（冲/主/保）', '文书PS/CV初稿', '推荐信沟通', 'GRE/GMAT按需']],
    ['大三下', '递交申请', ['9-12月轮次递交', '面试准备', '语言刷分最后窗口', '存款证明与签证材料']],
    ['大四上', 'offer 季', ['offer比较与留位费', '签证/住宿/机票', '毕设答辩', '行前学术英语']],
    ['大四下', '出发', ['签证体检', '先修课与租房', '校友网络接入', '海外实习信息']]
  ],
  startup: [
    ['大一上', '想法池', ['记录痛点与想法', '加入创业社团/孵化器', '比赛围观（互联网+）', '技能栈打底']],
    ['大一下', '小验证', ['周末MVP小项目', '用户访谈10人', '大创立项', '组队互补成员']],
    ['大二上', '产品迭代', ['MVP上线与反馈', '互联网+/挑战杯报名', '学校创业基金申请', '财务与股权常识']],
    ['大二下', '比赛背书', ['省赛目标', '孵化器入驻', '商业模式画布', '法务/知识产权入门']],
    ['大三上', '商业化试水', ['第一笔收入或订单', '国赛冲刺', '融资路演练习', '学业底线管理']],
    ['大三下', '取舍决策', ['休学创业政策了解', '全职/兼职路线评估', '团队股权协议', '保底学历完成计划']],
    ['大四上', '落地或回归', ['公司注册/园区政策', '或转向就业/读研', '毕设与项目结合', '校友导师复盘']],
    ['大四下', '下一阶段', ['融资/营收里程碑', '或入职积累资源', '毕设答辩', '长期路线复盘']]
  ]
};

// 赛事资料整理日期：2026-11-26。时间窗口和入口供参考，以当年官方及学校通知为准。
// 字段契约（数组顺序即展示顺序，共 28 条）：
//   mo        时间窗口文本（经验性月份，不表示当年已公布日期）
//   name      名称（必填，≤40）
//   category  分类（必填，竞赛/证书/考试；缺失或非法归「其他」）
//   level     级别（必填，国家级/国际级/省部级/校级；缺失或非法归「级别待定」）
//   desc      简介（选填，≤120，空则不渲染）
//   official  官网或官方通知 URL（必填，http/https 绝对地址，≤2048）
//   signup    报名或报名通知 URL（可与 official 相同，不代表直达报名系统）
//   pkg       竞赛资料 [{ label, url }]（选填，≤8 条，label ≤40）
//   tutorial  教程或备赛搜索 [{ label, url }]（选填，≤8 条，label ≤40）
export const CALENDAR = [
  { mo: '4月', name: '蓝桥杯省赛', category: '竞赛', level: '国家级', desc: '软件/电子/视觉/AI 赛道；省赛 4 月，国赛 5–6 月；在线报名。',
    official: 'https://dasai.lanqiao.cn', signup: 'https://dasai.lanqiao.cn',
    pkg: [{ label: '第十八届报名指南/通知', url: 'https://dasai.lanqiao.cn/notices/4042' }],
    tutorial: [{ label: '蓝桥杯官方备赛系统', url: 'https://dasai.lanqiao.cn' }, { label: 'B站 蓝桥杯备赛', url: 'https://search.bilibili.com/all?keyword=蓝桥杯备赛' }] },
  { mo: '5月', name: '挑战杯', category: '竞赛', level: '国家级', desc: '奇数年「课外学术科技作品竞赛」(大挑)、偶数年「创业计划竞赛」(小挑)；校赛→省赛→国赛。',
    official: 'https://www.tiaozhanbei.net', signup: 'https://www.tiaozhanbei.net',
    pkg: [{ label: '挑战杯官网通知公告', url: 'https://www.tiaozhanbei.net' }],
    tutorial: [{ label: '挑战杯官网-参赛指南/项目库', url: 'https://www.tiaozhanbei.net/focus' }, { label: 'B站 挑战杯备赛', url: 'https://search.bilibili.com/all?keyword=挑战杯备赛' }] },
  { mo: '8-10月', name: '中国国际大学生创新大赛(互联网+)', category: '竞赛', level: '国家级', desc: '原互联网+大赛；通常下半年报名，具体时间以当年通知为准；校赛→省赛→国赛，可做产业赛道企业命题。',
    official: 'https://cy.ncss.cn', signup: 'https://cy.ncss.cn',
    pkg: [{ label: '教育部赛事通知（请核对当年安排）', url: 'https://hudong.moe.gov.cn/srcsite/A08/s5672/202607/t20260731_1445670.html' }],
    tutorial: [{ label: '全国大学生创业服务网-资料下载', url: 'https://cy.ncss.cn' }, { label: 'B站 互联网+备赛', url: 'https://search.bilibili.com/all?keyword=互联网+创新创业大赛备赛' }] },
  { mo: '9月', name: '全国大学生数学建模竞赛(国赛)', category: '竞赛', level: '国家级', desc: '高教社杯，3 人组队 72 小时；报名通过中国知网竞赛管理系统。',
    official: 'https://www.mcm.edu.cn', signup: 'https://cumcm.cnki.net',
    pkg: [{ label: '官网-报名通知与赛题', url: 'https://www.mcm.edu.cn' }],
    tutorial: [{ label: '历年赛题与优秀论文', url: 'https://www.mcm.edu.cn' }, { label: 'B站 数学建模入门', url: 'https://search.bilibili.com/all?keyword=数学建模入门' }] },
  { mo: '2月', name: '美国大学生数学建模竞赛 MCM/ICM', category: '竞赛', level: '国际级', desc: '次年 2 月，4 天 4 夜；全英文论文，在线报名缴费。',
    official: 'https://www.comap.com/undergraduate/contests/mcm', signup: 'https://www.comap.com/undergraduate/contests/mcm',
    pkg: [{ label: 'COMAP 官方说明', url: 'https://www.comap.com/undergraduate/contests/mcm' }],
    tutorial: [{ label: 'B站 美赛备赛', url: 'https://search.bilibili.com/all?keyword=美赛MCM备赛' }] },
  { mo: '7-8月', name: '全国大学生电子设计竞赛', category: '竞赛', level: '国家级', desc: '单数年 8–9 月全国赛，双数年专题赛；3 人组队封闭 4 天 3 夜。',
    official: 'http://nuedc.xjtu.edu.cn', signup: 'https://www.nuedc-training.com.cn',
    pkg: [{ label: '电赛培训网-通知与资料', url: 'https://www.nuedc-training.com.cn' }],
    tutorial: [{ label: '电赛官方培训网', url: 'https://www.nuedc-training.com.cn' }, { label: 'B站 电赛备赛', url: 'https://search.bilibili.com/all?keyword=全国大学生电子设计竞赛备赛' }] },
  { mo: '9-10月', name: '华为ICT大赛', category: '竞赛', level: '国际级', desc: '实践赛/创新赛/云赛道；报名 8–10 月，华为云开发者平台提交作品。',
    official: 'https://e.huawei.com/cn/talent/#/ict-academy/ict-contest', signup: 'https://e.huawei.com/cn/talent/#/ict-academy/ict-contest',
    pkg: [{ label: '华为ICT大赛全球站', url: 'https://www.huawei.com/minisite/ict-competition-2025-2026-global/cn/' }],
    tutorial: [{ label: '华为云开发者-大赛平台', url: 'https://gallery.developer.huaweicloud.com/gallery/competition' }, { label: 'B站 华为ICT备赛', url: 'https://search.bilibili.com/all?keyword=华为ICT大赛备赛' }] },
  { mo: '3-5月', name: '中国大学生计算机设计大赛', category: '竞赛', level: '国家级', desc: '软件应用/微课/物联网/AI 等 11 大类；省赛 4–5 月，国赛 7–8 月。',
    official: 'http://jsjds.blcu.edu.cn', signup: 'https://2026.jsjds.com.cn',
    pkg: [{ label: '4C2026 通知与竞赛规程', url: 'https://jsjds.blcu.edu.cn/info/1042/2294.htm' }],
    tutorial: [{ label: '官网-资料下载', url: 'http://jsjds.blcu.edu.cn' }, { label: 'B站 计算机设计大赛', url: 'https://search.bilibili.com/all?keyword=中国大学生计算机设计大赛' }] },
  { mo: '3月', name: '中国软件杯', category: '竞赛', level: '国家级', desc: '软件设计大赛，企业命题+自主命题；报名 3–7 月，全程不收取学生费用。',
    official: 'https://www.cnsoftbei.com', signup: 'https://www.cnsoftbei.com/join/user/signup',
    pkg: [{ label: '第十五届大赛通知', url: 'https://www.cnsoftbei.com/content-74-1287-1.html' }],
    tutorial: [{ label: '官网-赛题与资料', url: 'https://www.cnsoftbei.com' }, { label: 'B站 软件杯备赛', url: 'https://search.bilibili.com/all?keyword=中国软件杯' }] },
  { mo: '3月', name: '团体程序设计天梯赛 GPLT', category: '竞赛', level: '国家级', desc: '校队 10–20 人，3 月线上赛；PTA 平台题库刷题备赛。',
    official: 'https://gplt.pintia.cn', signup: 'https://gplt.pintia.cn',
    pkg: [{ label: '天梯赛官网-规程与通知', url: 'https://gplt.pintia.cn' }],
    tutorial: [{ label: 'PTA 题库练习', url: 'https://pintia.cn' }, { label: 'B站 天梯赛备赛', url: 'https://search.bilibili.com/all?keyword=团体程序设计天梯赛' }] },
  { mo: '3-5月', name: '大学生创新创业训练计划(大创)', category: '其他', level: '省部级', desc: '创新/创业训练、创业实践三类；校荐立项，3–5 月申报，中期/结题检查。',
    official: 'https://cy.ncss.cn', signup: 'https://cy.ncss.cn',
    pkg: [{ label: '全国大学生创业服务网-大创', url: 'https://cy.ncss.cn' }],
    tutorial: [{ label: '大创申报指南', url: 'https://cy.ncss.cn' }, { label: 'B站 大创申报', url: 'https://search.bilibili.com/all?keyword=大学生创新创业训练计划大创' }] },
  { mo: '6/12月', name: '四六级 CET', category: '考试', level: '国家级', desc: '笔试 6 月、12 月；口试 5 月、11 月；报名以学校通知为准。',
    official: 'https://cet.neea.edu.cn', signup: 'https://cet.neea.edu.cn',
    pkg: [{ label: 'CET 官网-通知与准考证', url: 'https://cet.neea.edu.cn' }],
    tutorial: [{ label: 'B站 四六级备考', url: 'https://search.bilibili.com/all?keyword=英语四六级备考' }] },
  { mo: '3/9月', name: '全国计算机等级考试 NCRE', category: '证书', level: '国家级', desc: '一级~四级，3 月、9 月各一次；机考，证书长期有效。',
    official: 'https://ncre.neea.edu.cn', signup: 'https://ncre.neea.edu.cn',
    pkg: [{ label: 'NCRE 官网-报名与大纲', url: 'https://ncre.neea.edu.cn' }],
    tutorial: [{ label: 'B站 计算机二级备考', url: 'https://search.bilibili.com/all?keyword=全国计算机等级考试二级' }] },
  { mo: '5/11月', name: '软考(计算机技术与软件专业技术资格)', category: '证书', level: '国家级', desc: '初/中/高级，以考代评；5 月、11 月各一次。',
    official: 'https://www.ruankao.org.cn', signup: 'https://www.ruankao.org.cn',
    pkg: [{ label: '软考官网-报名入口与大纲', url: 'https://www.ruankao.org.cn' }],
    tutorial: [{ label: 'B站 软考备考', url: 'https://search.bilibili.com/all?keyword=软考备考' }] },
  { mo: '全年', name: '雅思 IELTS', category: '考试', level: '国际级', desc: '每月多场，建议提前 2 个月抢考位；可用于出国或部分项目英语替代。',
    official: 'https://chinaielts.org', signup: 'https://chinaielts.org',
    pkg: [{ label: '雅思中文官网', url: 'https://chinaielts.org' }],
    tutorial: [{ label: 'B站 雅思备考', url: 'https://search.bilibili.com/all?keyword=雅思备考' }] },
  { mo: '全年', name: '托福 TOEFL', category: '考试', level: '国际级', desc: '每月多场；出国申请主流语言成绩。',
    official: 'https://toefl.cn', signup: 'https://toefl.cn',
    pkg: [{ label: '托福中文官网', url: 'https://toefl.cn' }],
    tutorial: [{ label: 'B站 托福备考', url: 'https://search.bilibili.com/all?keyword=托福备考' }] },
  { mo: '10/12月', name: '考研(全国硕士研究生招生考试)', category: '考试', level: '国家级', desc: '10 月研招网报名，12 月底初试，次年 3–4 月复试。',
    official: 'https://yz.chsi.com.cn', signup: 'https://yz.chsi.com.cn',
    pkg: [{ label: '中国研究生招生信息网', url: 'https://yz.chsi.com.cn' }],
    tutorial: [{ label: 'B站 考研复习规划', url: 'https://search.bilibili.com/all?keyword=考研复习规划' }] },
  { mo: '9月', name: '推免服务(保研)', category: '其他', level: '国家级', desc: '9 月推免服务系统开放；夏令营 7–8 月，预推免 9 月。',
    official: 'https://yz.chsi.com.cn/tm/', signup: 'https://yz.chsi.com.cn/tm/',
    pkg: [{ label: '全国推免服务系统', url: 'https://yz.chsi.com.cn/tm/' }],
    tutorial: [{ label: 'B站 保研准备', url: 'https://search.bilibili.com/all?keyword=保研准备' }] },
  { mo: '10/11月', name: '国家公务员考试(国考)', category: '考试', level: '国家级', desc: '10 月报名，11 月底笔试；中央机关及其直属机构。',
    official: 'https://bm.scs.gov.cn', signup: 'https://bm.scs.gov.cn',
    pkg: [{ label: '国考报名专题', url: 'https://bm.scs.gov.cn' }],
    tutorial: [{ label: 'B站 国考备考', url: 'https://search.bilibili.com/all?keyword=国家公务员考试备考' }] },
  { mo: '2/3月', name: '广西区考(公务员)', category: '考试', level: '省部级', desc: '广西区考，1–2 月报名、3 月笔试，与多省联考同期。',
    official: 'https://www.gxpta.com.cn', signup: 'https://www.gxpta.com.cn',
    pkg: [{ label: '广西人事考试网-区考报名', url: 'https://www.gxpta.com.cn' }],
    tutorial: [{ label: 'B站 广西区考', url: 'https://search.bilibili.com/all?keyword=广西公务员区考备考' }] }
];

CALENDAR.push(
  { mo: '5-8月', name: '全国大学生机器人大赛 RoboMaster', category: '竞赛', level: '国家级', desc: '机器人工程、嵌入式、视觉与团队协作；适合电子、自动化和计算机方向。',
    official: 'https://www.robomaster.com', signup: 'https://www.robomaster.com',
    pkg: [{ label: 'RoboMaster 官方赛事信息', url: 'https://www.robomaster.com' }],
    tutorial: [{ label: 'B站 RoboMaster 备赛', url: 'https://search.bilibili.com/all?keyword=RoboMaster备赛' }] },
  { mo: '10-11月', name: '全国大学生数学竞赛', category: '竞赛', level: '国家级', desc: '数学类与非数学类赛道，适合通过高数学习检验数学基础。',
    official: 'http://www.cmathc.cn', signup: 'http://www.cmathc.cn',
    pkg: [{ label: '数学竞赛官方信息', url: 'http://www.cmathc.cn' }],
    tutorial: [{ label: 'B站 大学生数学竞赛备赛', url: 'https://search.bilibili.com/all?keyword=大学生数学竞赛备赛' }] },
  { mo: '4-5月', name: '全国大学生英语竞赛 NECCS', category: '竞赛', level: '国家级', desc: '英语综合应用能力竞赛，可结合四六级与日常英语学习准备。',
    official: 'https://www.chinaneccs.cn', signup: 'https://www.chinaneccs.cn',
    pkg: [{ label: 'NECCS 官方通知与说明', url: 'https://www.chinaneccs.cn' }],
    tutorial: [{ label: 'B站 全国大学生英语竞赛备赛', url: 'https://search.bilibili.com/all?keyword=全国大学生英语竞赛备赛' }] },
  { mo: '5-8月', name: '全国大学生信息安全竞赛', category: '竞赛', level: '国家级', desc: '网络攻防、系统安全与创新实践，适合网络安全和计算机方向。',
    official: 'http://www.ciscn.cn', signup: 'http://www.ciscn.cn',
    pkg: [{ label: '信息安全竞赛官方信息', url: 'http://www.ciscn.cn' }],
    tutorial: [{ label: 'B站 信息安全竞赛入门', url: 'https://search.bilibili.com/all?keyword=大学生信息安全竞赛入门' }] },
  { mo: '3-7月', name: '全国大学生电子商务“三创赛”', category: '竞赛', level: '国家级', desc: '创新、创意及创业挑战赛，重视项目实践、商业模式与团队展示。',
    official: 'http://www.3chuang.net', signup: 'http://www.3chuang.net',
    pkg: [{ label: '三创赛官方通知与规程', url: 'http://www.3chuang.net' }],
    tutorial: [{ label: 'B站 电子商务三创赛备赛', url: 'https://search.bilibili.com/all?keyword=电子商务三创赛备赛' }] },
  { mo: '3-8月', name: '中国大学生服务外包创新创业大赛', category: '竞赛', level: '国家级', desc: '企业命题与创新创业实践，覆盖软件服务、产品设计与团队协作。',
    official: 'http://www.fwwb.com.cn', signup: 'http://www.fwwb.com.cn',
    pkg: [{ label: '服务外包大赛官方信息', url: 'http://www.fwwb.com.cn' }],
    tutorial: [{ label: 'B站 服务外包大赛备赛', url: 'https://search.bilibili.com/all?keyword=服务外包创新创业大赛备赛' }] },
  { mo: '8-10月', name: '中国机器人大赛暨 RoboCup 中国赛', category: '竞赛', level: '国家级', desc: '机器人控制、视觉识别、智能系统与现场调试，适合软硬件结合方向。',
    official: 'http://www.robocup.org.cn', signup: 'http://www.robocup.org.cn',
    pkg: [{ label: 'RoboCup 中国赛官方信息', url: 'http://www.robocup.org.cn' }],
    tutorial: [{ label: 'B站 RoboCup 中国赛备赛', url: 'https://search.bilibili.com/all?keyword=RoboCup中国赛备赛' }] },
  { mo: '3-8月', name: '全国大学生广告艺术大赛', category: '竞赛', level: '国家级', desc: '平面、视频、策划与互动创意，适合设计、传媒和跨专业项目展示。',
    official: 'http://www.sun-ada.net', signup: 'http://www.sun-ada.net',
    pkg: [{ label: '大广赛官方通知与命题', url: 'http://www.sun-ada.net' }],
    tutorial: [{ label: 'B站 大广赛作品与备赛', url: 'https://search.bilibili.com/all?keyword=全国大学生广告艺术大赛备赛' }] }
);

export const WEEK_TEMPLATE = {
  monday: '核心课程深度学习 + 当日作业清零',
  tuesday: '薄弱专项突破（指针/算法/阅读）',
  wednesday: '课程日：跟紧实验课 + 晚间复盘笔记',
  thursday: '目标实践（项目/竞赛/英语真题）',
  friday: '错题与知识框架整理 + 周中自测',
  saturday: '整块时间：项目推进或套题模考',
  sunday: '周复盘 + 下周计划 + 休息充电'
};

export const MOODS = ['状态满格', '平稳推进', '有点疲惫', '被拖延困扰', '焦虑内耗'];