import { analyzeScheduleSlots, WEEKDAY_LABELS } from '../schedule-slots.js';
import { extractQueryTokens, searchCompetitions, searchGuetKnowledge } from './knowledge-base.js';

export const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_guet_notices',
      description: '检索桂林电子科技大学官网公开通知公告与学术信息，用于回答校内近期通知、竞赛报名、考试与讲座安排。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '检索关键词，如 竞赛、四六级、招聘、讲座' },
          category: { type: 'string', description: '可选分类：竞赛/就业/学术/教务/通知' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_competitions',
      description: '检索星航竞赛与证书指南（28项赛事与考试）以及桂电学业经验知识库，返回时间窗口、级别与官方链接。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '竞赛名称、目标方向或关键词，如 蓝桥杯、保研、机器人、四级' },
          category: { type: 'string', description: '可选分类：竞赛/证书/考试/其他' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'analyze_schedule',
      description: '分析学生已导入课表的星期与节次分布，找出满课日、空余时段与时间冲突，用于安排学习与备赛。',
      parameters: {
        type: 'object',
        properties: {
          day: { type: 'string', description: '可选星期几，如 周三、星期一' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_execution_stats',
      description: '读取学生当前的 12 周规划、任务完成率、逾期任务、本周有效专注时长与最近复盘情况。',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  }
];

const TOOL_LABELS = {
  search_guet_notices: '检索桂电官网通知',
  search_competitions: '匹配竞赛与校内知识库',
  analyze_schedule: '分析课表忙闲与冲突',
  get_execution_stats: '读取学业规划与执行数据'
};

export function sanitizeAgentContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const plans = Array.isArray(raw.plans)
    ? raw.plans.slice(0, 5).map((plan) => ({
        id: String(plan?.id || '').slice(0, 40),
        goal: String(plan?.goal || '').slice(0, 120),
        grade: String(plan?.grade || '').slice(0, 20),
        weeklyHours: Number(plan?.weeklyHours) || 0,
        courses: String(plan?.courses || '').slice(0, 300),
        doneCount: Number(plan?.doneCount) || 0,
        totalCount: Number(plan?.totalCount) || 0
      }))
    : [];
  const overdueTasks = Array.isArray(raw.overdueTasks)
    ? raw.overdueTasks.slice(0, 8).map((task) => ({
        title: String(task?.title || '').slice(0, 120),
        dueDate: String(task?.dueDate || '').slice(0, 20),
        quadrant: String(task?.quadrant || '').slice(0, 20)
      }))
    : [];
  const scheduleEntries = Array.isArray(raw.scheduleEntries) ? raw.scheduleEntries.slice(0, 80) : [];
  const scheduleCourses = Array.isArray(raw.scheduleCourses) ? raw.scheduleCourses.slice(0, 30).map((c) => String(c).slice(0, 60)) : [];
  return {
    plans,
    overdueTasks,
    pendingCount: Number(raw.pendingCount) || 0,
    completedCount: Number(raw.completedCount) || 0,
    xp: Number(raw.xp) || 0,
    streak: Number(raw.streak) || 0,
    focusWeekMinutes: Number(raw.focusWeekMinutes) || 0,
    interruptionCount: Number(raw.interruptionCount) || 0,
    dailyGoalMinutes: Number(raw.dailyGoalMinutes) || 120,
    latestReview: raw.latestReview && typeof raw.latestReview === 'object'
      ? {
          date: String(raw.latestReview.date || '').slice(0, 20),
          mood: String(raw.latestReview.mood || '').slice(0, 20),
          text: String(raw.latestReview.text || '').slice(0, 400)
        }
      : null,
    scheduleName: String(raw.scheduleName || '').slice(0, 80),
    scheduleCourses,
    scheduleEntries
  };
}

export function buildContextSummary(context) {
  const parts = [];
  if (context.plans?.length) {
    const active = context.plans[0];
    parts.push(`当前主航线：「${active.goal}」（${active.grade || '在校'}，每周计划 ${active.weeklyHours}h，课程：${active.courses || '未填'}，进度 ${active.doneCount}/${active.totalCount}）。`);
  }
  if (context.scheduleCourses?.length) {
    const slots = analyzeScheduleSlots(context.scheduleEntries);
    parts.push(`已导入课表「${context.scheduleName || '当前课表'}」共 ${context.scheduleCourses.length} 门课：${context.scheduleCourses.slice(0, 8).join('、')}。${slots.summaryText}`);
  }
  if (context.overdueTasks?.length || context.pendingCount > 0) {
    parts.push(`任务执行：已完成 ${context.completedCount} 项，待完成 ${context.pendingCount} 项，其中逾期 ${context.overdueTasks.length} 项${context.overdueTasks.length ? `（如：${context.overdueTasks.slice(0, 3).map((t) => `${t.title}[${t.dueDate}]`).join('；')}）` : ''}。`);
  }
  if (context.focusWeekMinutes > 0 || context.interruptionCount > 0 || context.xp > 0) {
    parts.push(`本周有效专注 ${context.focusWeekMinutes} 分钟（日目标 ${context.dailyGoalMinutes} 分钟，中断 ${context.interruptionCount} 次），累计 ${context.xp} XP，连续打卡 ${context.streak} 天。`);
  }
  if (context.latestReview?.text) {
    parts.push(`最近复盘（${context.latestReview.date} · ${context.latestReview.mood}）：${context.latestReview.text}`);
  }
  return parts.join('\n');
}

export function selectToolsForQuery(query, context) {
  const text = String(query || '').trim();
  const calls = [];
  if (/通知|公告|教务处|官网|最新消息|学术讲座|近期活动|学校消息/.test(text)) {
    calls.push({ name: 'search_guet_notices', args: { query: text } });
  }
  if (/竞赛|比赛|蓝桥|挑战杯|互联网|电赛|建模|华为|ict|robomaster|大创|软考|四级|六级|雅思|托福|保研|考研|考公|转专业|证书/.test(text.toLowerCase())) {
    calls.push({ name: 'search_competitions', args: { query: text } });
  }
  if (/课表|周[一二三四五六日天]|星期|空余|空闲|时间安排|冲突|实验课|排课|什么时候/.test(text) && (context.scheduleEntries?.length || context.scheduleCourses?.length)) {
    calls.push({ name: 'analyze_schedule', args: { query: text } });
  }
  if (/进度|打卡|逾期|拖延|复盘|专注|番茄|时间够吗|完不成|计划|任务|效率|调整/.test(text) && (context.plans?.length || context.pendingCount > 0 || context.focusWeekMinutes > 0)) {
    calls.push({ name: 'get_execution_stats', args: {} });
  }
  return calls;
}

export async function runAgentTool(name, args = {}, { context = {}, getNotices } = {}) {
  const label = TOOL_LABELS[name] || name;
  if (name === 'search_guet_notices') {
    if (typeof getNotices !== 'function') {
      return { tool: name, label, summary: '通知服务未启用', data: { items: [] } };
    }
    try {
      const noticeData = await getNotices(false);
      const items = Array.isArray(noticeData?.items) ? noticeData.items : [];
      const tokens = extractQueryTokens(args.query || '');
      const category = String(args.category || '').trim();
      const filtered = items.filter((item) => {
        if (category && item.category !== category) return false;
        if (!tokens.length) return true;
        const text = `${item.title} ${item.summary} ${item.category}`.toLowerCase();
        return tokens.some((token) => text.includes(token));
      });
      const matched = (filtered.length ? filtered : items).slice(0, 4).map((item) => ({
        title: item.title,
        category: item.category,
        date: item.date,
        summary: item.summary,
        url: item.url
      }));
      const summary = matched.length
        ? `从桂电官网缓存检索到 ${matched.length} 条相关通知`
        : (noticeData?.error || '暂无匹配通知，建议查看学校官网');
      return { tool: name, label, summary, data: { items: matched, stale: Boolean(noticeData?.stale) } };
    } catch {
      return { tool: name, label, summary: '桂电官网暂时无法直连，已跳过在线检索', data: { items: [] } };
    }
  }

  if (name === 'search_competitions') {
    const query = String(args.query || '');
    const competitions = searchCompetitions({ query, category: args.category || '', limit: 5 });
    const knowledge = searchGuetKnowledge(query, 3);
    const summary = `匹配到 ${competitions.length} 项赛事/考试与 ${knowledge.length} 条桂电学业指南`;
    return { tool: name, label, summary, data: { competitions, knowledge } };
  }

  if (name === 'analyze_schedule') {
    const slots = analyzeScheduleSlots(context.scheduleEntries || []);
    if (!slots.hasEntries) {
      const fallback = context.scheduleCourses?.length
        ? `已识别 ${context.scheduleCourses.length} 门课程，但缺少具体星期/节次记录`
        : '当前账号尚未上传课表，建议前往个人中心或智能规划页上传 DOCX/PDF 课表';
      return { tool: name, label, summary: fallback, data: { hasEntries: false, courses: context.scheduleCourses || [] } };
    }
    const dayFilter = String(args.day || args.query || '');
    const focusDays = Object.entries(WEEKDAY_LABELS)
      .filter(([, zh]) => dayFilter.includes(zh))
      .map(([key, zh]) => ({ day: zh, classes: slots.byDay[key] }));
    const summary = `已分析 ${context.scheduleCourses?.length || 0} 门课表：空余较多日为 ${slots.weekdayFree.map((k) => WEEKDAY_LABELS[k]).join('、') || '周末'}`;
    return {
      tool: name,
      label,
      summary,
      data: {
        hasEntries: true,
        busyDays: slots.busyDays.map((k) => WEEKDAY_LABELS[k]),
        freeDays: slots.weekdayFree.map((k) => WEEKDAY_LABELS[k]),
        summaryText: slots.summaryText,
        focusDays
      }
    };
  }

  if (name === 'get_execution_stats') {
    const active = context.plans?.[0] || null;
    const summary = active
      ? `主航线完成 ${active.doneCount}/${active.totalCount}，逾期 ${context.overdueTasks?.length || 0} 项，本周专注 ${context.focusWeekMinutes || 0} 分钟`
      : `本周专注 ${context.focusWeekMinutes || 0} 分钟，累计 ${context.xp || 0} XP`;
    return {
      tool: name,
      label,
      summary,
      data: {
        activePlan: active,
        overdueTasks: context.overdueTasks || [],
        pendingCount: context.pendingCount || 0,
        completedCount: context.completedCount || 0,
        focusWeekMinutes: context.focusWeekMinutes || 0,
        interruptionCount: context.interruptionCount || 0,
        latestReview: context.latestReview || null
      }
    };
  }

  return { tool: name, label, summary: '未知工具已跳过', data: {} };
}

export function buildActionSuggestions(query, toolResults, context) {
  const text = String(query || '').trim();
  const actions = [];
  const compResult = toolResults.find((r) => r.tool === 'search_competitions');
  const firstComp = compResult?.data?.competitions?.[0];

  if (firstComp) {
    actions.push({
      type: 'add_task',
      label: `加入打卡：调研「${firstComp.name}」赛制与往届真题`,
      title: `调研「${firstComp.name}」官方赛制、时间节点与组队要求`,
      quadrant: '重要不紧急',
      estimatedMinutes: 45
    });
  } else if (/指针|高数|四级|六级|英语|算法|复习|学习|作业|项目|备赛|计划/.test(text)) {
    const topic = text.replace(/[？?！!。，,\s]/g, '').slice(0, 16) || '核心任务';
    actions.push({
      type: 'add_task',
      label: '将本轮行动加入打卡清单',
      title: `专项推进：${topic}（45分钟可验证练习）`,
      quadrant: context.overdueTasks?.length ? '重要且紧急' : '重要不紧急',
      estimatedMinutes: 45
    });
  }

  if (/专注|拖延|学不下去|复习|刷题|指针|高数|英语|写代码|启动|开始/.test(text)) {
    actions.push({
      type: 'start_focus',
      label: '立即开启 25 分钟专注深潜',
      minutes: 25
    });
  }

  if (compResult?.data?.competitions?.length) {
    actions.push({ type: 'open_view', label: '打开竞赛指南详情', view: 'road' });
  } else if (!context.plans?.length || /生成.*航线|重新规划|12周|学习规划/.test(text)) {
    actions.push({ type: 'open_view', label: '前往生成 12 周智能规划', view: 'plan' });
  } else if (context.overdueTasks?.length) {
    actions.push({ type: 'open_view', label: `处理 ${context.overdueTasks.length} 项逾期任务`, view: 'tasks' });
  }

  return actions.slice(0, 3);
}

export function buildLocalAgentReply(query, toolResults, context) {
  const text = String(query || '').trim();
  const sections = [];

  const compRes = toolResults.find((r) => r.tool === 'search_competitions');
  const noticeRes = toolResults.find((r) => r.tool === 'search_guet_notices');
  const schedRes = toolResults.find((r) => r.tool === 'analyze_schedule');
  const statsRes = toolResults.find((r) => r.tool === 'get_execution_stats');

  if (schedRes?.data?.hasEntries) {
    sections.push(`**课表空闲诊断**\n- ${schedRes.data.summaryText}\n- 建议把高难度深度学习与备赛实践优先放到**${schedRes.data.freeDays.join('、') || '周末整块时间'}**，满课日只保留 30 分钟复盘。`);
  }

  if (statsRes?.data?.activePlan || statsRes?.data?.overdueTasks?.length) {
    const p = statsRes.data.activePlan;
    const overdue = statsRes.data.overdueTasks || [];
    sections.push(`**你的当前执行状态**\n${p ? `- 当前主航线「${p.goal}」已完成 **${p.doneCount}/${p.totalCount}** 项任务。\n` : ''}- 本周有效专注 **${statsRes.data.focusWeekMinutes} 分钟**（中断 ${statsRes.data.interruptionCount} 次）${overdue.length ? `，当前有 **${overdue.length} 项逾期任务**（建议先拆小任务清掉「${overdue[0].title}」）` : ''}。`);
  }

  if (noticeRes?.data?.items?.length) {
    sections.push(`**校内最新相关通知（guet.edu.cn）**\n${noticeRes.data.items.map((n) => `- [${n.category}] ${n.title}（${n.date || '近期'}）`).join('\n')}\n- 可点击顶栏「通知」查看全文与原链接。`);
  }

  if (compRes?.data?.competitions?.length || compRes?.data?.knowledge?.length) {
    const comps = compRes.data.competitions || [];
    const kb = compRes.data.knowledge || [];
    if (comps.length) {
      sections.push(`**匹配的赛事/考试窗口**\n${comps.slice(0, 3).map((c) => `- **${c.name}**（${c.level} · 参考窗口 ${c.mo}）：${c.desc}`).join('\n')}`);
    }
    if (kb.length) {
      sections.push(`**桂电学业经验提示**\n${kb.slice(0, 2).map((k) => `- **${k.title}**：${k.summary}`).join('\n')}`);
    }
  }

  if (!sections.length) {
    if (/保研|读研|考研/.test(text)) {
      sections.push('**读研航线建议**\n- 大一/大二稳住核心课绩点（高数/英语冲 85–90+）并一次过四六级。\n- 大二下起结合大创或学科竞赛攒科研/工程产出，大三关注夏令营与官方推免政策。');
    } else if (/就业|秋招|实习|工作/.test(text)) {
      sections.push('**就业航线建议**\n- 夯实 C 语言/数据结构与至少 1 个可运行项目。\n- 大二通过蓝桥杯/华为ICT大赛/软件杯沉淀项目证据，大三冲刺日常与暑期实习。');
    } else if (/指针|c语言/i.test(text)) {
      sections.push('**C 语言指针突破法**\n- 先画内存图区分「地址」和「值」，依次练透：①指针改值 ②数组指针遍历 ③函数传址。\n- 用 1 个 25 分钟番茄钟集中手写 3 道改错与输出题，立刻见效。');
    } else if (/四级|六级|英语/.test(text)) {
      sections.push('**英语过级安排**\n- 每天 40 分钟高频词 + 每周 2 套听力阅读真题精析，考前 6 周固定每周 1 篇作文与翻译批改。');
    } else {
      sections.push(`**桂小星建议**\n- 先把目标拆成「本周可完成」的 45 分钟小任务，再按课表空余时段写进四象限。\n- 如已有课表或 12 周规划，可直接问我“结合我这周课表怎么安排复习”或“推荐适合我的比赛”。`);
    }
  }

  if (context.plans?.length && !statsRes) {
    sections.push(`*已结合你的主航线「${context.plans[0].goal}」进行匹配；当前为本地智能体规则引擎回答，配置大模型密钥后将由云端大模型实时推理。*`);
  } else {
    sections.push('*当前为本地智能体工具引擎回答（已实时检索本地数据）；配置大模型密钥后将由云端大模型联合工具推理。*');
  }

  return sections.join('\n\n');
}

export async function runAgentChat({
  messages,
  context: rawContext,
  systemPrompt,
  maasReady,
  maasFetch,
  getNotices,
  emit
}) {
  const context = sanitizeAgentContext(rawContext);
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const contextSummary = buildContextSummary(context);
  const toolResults = [];

  const executeToolAndEmit = async (name, args) => {
    emit({ agent_step: { type: 'tool_call', tool: name, label: TOOL_LABELS[name] || name, status: 'running' } });
    const result = await runAgentTool(name, args, { context, getNotices });
    toolResults.push(result);
    emit({ agent_step: { type: 'tool_result', tool: name, label: result.label, summary: result.summary, status: 'done' } });
    return result;
  };

  if (maasReady()) {
    try {
      const planningMessages = [
        {
          role: 'system',
          content: `${systemPrompt}\n\n${contextSummary ? `【当前学生画像与学业数据】\n${contextSummary}\n\n` : ''}如有需要，优先调用工具核实校内通知、竞赛窗口、课表冲突或任务进度，不要凭空编造。`
        },
        ...messages
      ];

      let modelUsedTools = false;
      try {
        const planRes = await maasFetch(planningMessages, {
          stream: false,
          timeout: 25000,
          maxTokens: 900,
          tools: AGENT_TOOLS,
          tool_choice: 'auto'
        });
        const planJson = await planRes.json();
        const assistantMsg = planJson?.choices?.[0]?.message;
        const toolCalls = Array.isArray(assistantMsg?.tool_calls) ? assistantMsg.tool_calls : [];

        if (toolCalls.length > 0) {
          modelUsedTools = true;
          const toolMessages = [assistantMsg];
          for (const call of toolCalls.slice(0, 4)) {
            const name = call?.function?.name;
            let args = {};
            try { args = JSON.parse(call?.function?.arguments || '{}'); } catch {}
            const result = await executeToolAndEmit(name, args);
            toolMessages.push({
              role: 'tool',
              tool_call_id: call.id || `call_${name}`,
              content: JSON.stringify(result.data)
            });
          }
          const finalStream = await maasFetch([...planningMessages, ...toolMessages], {
            stream: true,
            timeout: 90000,
            maxTokens: 1600
          });
          await pipeOpenAiSse(finalStream, emit);
          const actions = buildActionSuggestions(lastUser, toolResults, context);
          if (actions.length) emit({ agent_actions: actions });
          return;
        }

        if (assistantMsg?.content && selectToolsForQuery(lastUser, context).length === 0) {
          // No tools needed and model already produced a complete answer
          const text = String(assistantMsg.content);
          for (let i = 0; i < text.length; i += 24) {
            emit({ choices: [{ delta: { content: text.slice(i, i + 24) } }] });
          }
          const actions = buildActionSuggestions(lastUser, toolResults, context);
          if (actions.length) emit({ agent_actions: actions });
          return;
        }
      } catch {
        // Upstream model or proxy may not support OpenAI `tools`; fall back to deterministic ReAct prefetch + streaming
      }

      if (!modelUsedTools) {
        for (const call of selectToolsForQuery(lastUser, context)) {
          await executeToolAndEmit(call.name, call.args);
        }
      }

      const observationBlock = toolResults.length
        ? `\n\n【智能体工具检索结果（请直接基于以下真实结果回答，勿编造未出现的日期/文件）】\n${toolResults.map((r) => `- ${r.label}：${JSON.stringify(r.data)}`).join('\n')}`
        : '';

      const streamRes = await maasFetch(
        [
          {
            role: 'system',
            content: `${systemPrompt}${contextSummary ? `\n\n【当前学生画像与学业数据】\n${contextSummary}` : ''}${observationBlock}`
          },
          ...messages
        ],
        { stream: true, timeout: 90000, maxTokens: 1600 }
      );
      await pipeOpenAiSse(streamRes, emit);
      const actions = buildActionSuggestions(lastUser, toolResults, context);
      if (actions.length) emit({ agent_actions: actions });
      return;
    } catch {
      // Upstream completely failed; fall through to local agent reply
    }
  }

  for (const call of selectToolsForQuery(lastUser, context)) {
    await executeToolAndEmit(call.name, call.args);
  }
  const reply = buildLocalAgentReply(lastUser, toolResults, context);
  for (let i = 0; i < reply.length; i += 28) {
    emit({ choices: [{ delta: { content: reply.slice(i, i + 28) } }] });
  }
  const actions = buildActionSuggestions(lastUser, toolResults, context);
  if (actions.length) emit({ agent_actions: actions });
}

async function pipeOpenAiSse(upstream, emit) {
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const normalized = line.trim();
      if (!normalized.startsWith('data:')) continue;
      const payload = normalized.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) emit({ choices: [{ delta: { content: delta } }] });
      } catch {}
    }
  }
}
