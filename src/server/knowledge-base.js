import { CALENDAR } from '../../app-next/js/data.js';

export const GUET_KNOWLEDGE = [
  {
    id: 'guet-postgrad',
    title: '桂电保研与考研时间线要点',
    tags: ['保研', '推免', '考研', '读研', '绩点', 'GPA', '夏令营'],
    summary: '推免资格通常参考前六个学期综合成绩排名、外语水平及科研竞赛加分；大一大二核心任务是稳住专业核心课绩点与英语四六级，大三上准备大创结题/竞赛成果，大三下关注高校夏令营与本校当年教务处/研究生院推免办法（具体加分细则与名额以学校当年正式文件为准）。'
  },
  {
    id: 'guet-transfer',
    title: '转专业与跨方向补修建议',
    tags: ['转专业', '机器人', '自动化', '计算机', '跨专业', '补修'],
    summary: '高校转专业通常在大一学年期末有集中窗口，一般要求无挂科记录、达到目标学院绩点或笔试面试门槛；跨向计算机/自动化/机器人方向建议先补 C 语言、高等数学、电路/数电与单片机基础，具体条件以桂电教务处当年转专业通知为准。'
  },
  {
    id: 'guet-competitions',
    title: '桂电热门学科竞赛与第二课堂路径',
    tags: ['竞赛', '蓝桥杯', '电赛', '挑战杯', '互联网+', '华为', 'ICT', '开发者大赛', '第二课堂'],
    summary: '软件算法线可走蓝桥杯、天梯赛、中国软件杯；工程硬件线可走全国大学生电子设计竞赛、RoboMaster、智能车；综合创新线可走大创、中国国际大学生创新大赛、挑战杯及华为ICT/开发者大赛。参赛认定与学分置换请以校团委及创新创业学院最新目录为准。'
  },
  {
    id: 'guet-study-execution',
    title: '高数/英语/专业课防挂科与提分节奏',
    tags: ['高数', '四级', '六级', 'C语言', '指针', '期末', '复习', '挂科', '重修'],
    summary: '挂科会直接影响评奖评优、保研与毕业进度。建议每门核心课每周至少安排 2 次课后 45 分钟复盘，结合四象限把“重要且紧急”的薄弱环节放在课表无课整块时间，并用 25 分钟番茄钟保持专注执行。'
  },
  {
    id: 'guet-official-channels',
    title: '桂林电子科技大学校内权威信息入口',
    tags: ['教务处', '通知', '官网', '选课', '考试', '放假', '校历'],
    summary: '教务安排、选课、重修与学籍规定以桂林电子科技大学教务处官网通知为准；学术讲座与全校公告可在星航顶栏「通知」查看聚合自 guet.edu.cn 的公开通知摘要与原链接。'
  }
];

function scoreKeywords(text, tokens) {
  const normalized = String(text || '').toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (token && normalized.includes(token)) score += token.length >= 3 ? 3 : 2;
  }
  return score;
}

export function extractQueryTokens(query) {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw) return [];
  const words = raw
    .split(/[\s,，。！？；;、/：:（）()「」“”"'\n]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);
  const terms = new Set(words);
  const knownTerms = [
    '保研', '考研', '读研', '就业', '秋招', '实习', '考公', '选调', '出国', '雅思', '托福',
    '转专业', '蓝桥杯', '挑战杯', '互联网+', '电赛', '数学建模', '华为', 'ict', '开发者大赛',
    'robomaster', '大创', '四级', '六级', '软考', '计算机设计', '软件杯', '天梯赛',
    '高数', 'c语言', '指针', '课表', '通知', '公告', '竞赛', '证书', '复习', '专注', '复盘'
  ];
  for (const term of knownTerms) {
    if (raw.includes(term)) terms.add(term);
  }
  return [...terms];
}

export function searchCompetitions({ query = '', category = '', level = '', limit = 5 } = {}) {
  const tokens = extractQueryTokens(query);
  const scored = CALENDAR.filter((item) => {
    if (category && item.category !== category) return false;
    if (level && item.level !== level) return false;
    return true;
  }).map((item) => {
    const haystack = [item.name, item.desc, item.category, item.level, item.mo].join(' ');
    const score = tokens.length ? scoreKeywords(haystack, tokens) : 1;
    return { item, score };
  }).filter((entry) => entry.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ item }) => ({
    name: item.name,
    mo: item.mo,
    category: item.category,
    level: item.level,
    desc: item.desc,
    official: item.official
  }));
}

export function searchGuetKnowledge(query, limit = 3) {
  const tokens = extractQueryTokens(query);
  if (!tokens.length) return [];
  return GUET_KNOWLEDGE.map((doc) => {
    const haystack = [doc.title, doc.summary, ...doc.tags].join(' ');
    return { doc, score: scoreKeywords(haystack, tokens) };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ doc }) => ({ id: doc.id, title: doc.title, summary: doc.summary }));
}
