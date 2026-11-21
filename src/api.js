import { generatePlan } from './planner.js';

function isValidPlan(plan) {
  return Boolean(plan?.profile && Array.isArray(plan.phases) && plan.phases.length === 3 && Array.isArray(plan.priorities) && plan.priorities.length);
}

export async function requestPlan(profile, requestedEngine = 'rule') {
  const engine = requestedEngine === 'model' ? 'model' : 'rule';
  if (engine === 'rule') {
    return {
      plan: generatePlan(profile),
      meta: { engine: 'rule', requestedEngine: 'rule', fallback: false, message: '当前为本地规则生成' }
    };
  }

  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, engine })
    });
    if (!response.ok) throw new Error('规划服务请求失败');
    const result = await response.json();
    if (!isValidPlan(result.plan)) throw new Error('规划服务返回格式无效');
    return result;
  } catch {
    return {
      plan: generatePlan(profile),
      meta: {
        engine: 'rule',
        requestedEngine: engine,
        fallback: true,
        message: '规划服务不可用，当前为本地规则生成'
      }
    };
  }
}