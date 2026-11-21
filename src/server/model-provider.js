const DEFAULT_DIFY_BASE_URL = 'https://api.dify.ai/v1';

export function hasDifyConfiguration(env = process.env) {
  return typeof env.DIFY_API_KEY === 'string' && env.DIFY_API_KEY.trim().length > 0;
}

export function buildDifyInputs(profile) {
  const inputs = {
    courses: String(profile.courses || '').trim(),
    goal: String(profile.goal || '').trim(),
    grade: String(profile.grade || '').trim(),
    weekly_hours: String(profile.weeklyHours ?? '').trim(),
    weaknesses: String(profile.performance || profile.weaknesses || '').trim()
  };
  if (!inputs.courses || !inputs.goal) throw new Error('Dify 缺少必填 inputs');
  return inputs;
}

export async function runDifyWorkflow(profile, env = process.env) {
  if (!hasDifyConfiguration(env)) throw new Error('Dify 未配置');
  const baseUrl = (env.DIFY_BASE_URL || DEFAULT_DIFY_BASE_URL).replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/workflows/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.DIFY_API_KEY}`
    },
    body: JSON.stringify({
      inputs: buildDifyInputs(profile),
      response_mode: 'blocking',
      user: 'zhiya-web'
    }),
    signal: AbortSignal.timeout(75000)
  });
  if (!response.ok) throw new Error('Dify 工作流请求失败');
  const data = await response.json();
  const workflow = data?.data && typeof data.data === 'object' ? data.data : data;
  if (workflow?.status !== 'succeeded') throw new Error('Dify 工作流未成功完成');
  const output = workflow?.outputs?.plan;
  if (!output) throw new Error('Dify 工作流缺少规划输出');
  const plan = typeof output === 'string' ? JSON.parse(output) : output;
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('Dify 规划 JSON 无效');
  return plan;
}

export function hasModelConfiguration(env = process.env) {
  return ['HUAWEI_CLOUD_API_URL', 'HUAWEI_CLOUD_API_KEY', 'HUAWEI_CLOUD_MODEL']
    .every((key) => typeof env[key] === 'string' && env[key].trim().length > 0);
}

function text(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function textArray(value, expectedLength, fallback) {
  if (!Array.isArray(value)) return fallback;
  const normalized = value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
  return normalized.length === expectedLength ? normalized : fallback;
}

function normalizeModelPlan(content, basePlan) {
  const parsed = typeof content === 'string' ? JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')) : content;
  if (!parsed || typeof parsed !== 'object') throw new Error('模型返回内容不是有效对象');
  return {
    ...basePlan,
    analysis: basePlan.analysis.map((item, index) => ({
      ...item,
      title: text(parsed.analysis?.[index]?.title, item.title),
      content: text(parsed.analysis?.[index]?.content, item.content)
    })),
    priorities: basePlan.priorities.map((item, index) => ({
      ...item,
      reason: text(parsed.priorities?.[index]?.reason, item.reason),
      action: text(parsed.priorities?.[index]?.action, item.action)
    })),
    phases: basePlan.phases.map((item, index) => ({
      ...item,
      focus: text(parsed.phases?.[index]?.focus, item.focus),
      tasks: textArray(parsed.phases?.[index]?.tasks, 3, item.tasks),
      outcome: text(parsed.phases?.[index]?.outcome, item.outcome)
    })),
    nextSteps: textArray(parsed.nextSteps, 4, basePlan.nextSteps)
  };
}

function extractMessageContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((part) => part.text || '').join('');
  throw new Error('模型响应缺少文本内容');
}

export async function generateModelPlan(profile, basePlan, env = process.env) {
  if (!hasModelConfiguration(env)) throw new Error('模型服务未配置');
  const response = await fetch(env.HUAWEI_CLOUD_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.HUAWEI_CLOUD_API_KEY}`
    },
    body: JSON.stringify({
      model: env.HUAWEI_CLOUD_MODEL,
      temperature: 0.3,
      max_tokens: 2400,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: '你是大学生学业规划助手。基于给定规则规划进行个性化改写，只返回 JSON，不要输出 Markdown。保持课程名称、三阶段结构和可执行性，不虚构用户成绩、政策或院校信息。JSON 结构为 analysis、priorities、phases、nextSteps。analysis 恰好3项，每项含 title、content；priorities 数量与输入一致，每项含 reason、action；phases 恰好3项，每项含 focus、tasks、outcome，tasks 每项恰好3条；nextSteps 恰好4条。'
        },
        {
          role: 'user',
          content: JSON.stringify({ profile, basePlan })
        }
      ]
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('模型服务请求失败');
  const data = await response.json();
  return normalizeModelPlan(extractMessageContent(data), basePlan);
}