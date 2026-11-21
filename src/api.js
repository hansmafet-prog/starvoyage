import { normalizeDifyPlan } from './plan-normalizer.js';
import { generatePlan } from './planner.js';

const difyFallbackMessage = 'AI 暂不可用，已用本地规则生成';

function isValidLocalPlan(plan) {
  return Boolean(plan?.profile && Array.isArray(plan.phases) && plan.phases.length === 3 && Array.isArray(plan.priorities) && plan.priorities.length);
}

function localResult(profile, requestedEngine = 'rule', fallback = false) {
  const message = fallback
    ? requestedEngine === 'dify' ? difyFallbackMessage : '规划服务不可用，当前为本地规则生成'
    : '当前为本地规则生成';
  return {
    plan: generatePlan(profile),
    meta: { engine: 'rule', requestedEngine, fallback, message }
  };
}

export async function requestPlan(profile, requestedEngine = 'rule') {
  const engine = requestedEngine === 'model' || requestedEngine === 'dify' ? requestedEngine : 'rule';
  if (engine === 'rule') return localResult(profile);

  try {
    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, engine })
    };
    if (engine === 'dify') options.signal = AbortSignal.timeout(80000);
    const response = await fetch('/api/plan', options);
    if (!response.ok) throw new Error('规划接口请求失败');
    const result = await response.json();

    if (engine === 'model') {
      if (!isValidLocalPlan(result?.plan)) throw new Error('规划接口响应无效');
      return result;
    }
    if (!result?.plan || typeof result.plan !== 'object' || !result.meta) throw new Error('规划接口响应无效');
    if (result.meta.engine === 'dify') {
      return { plan: normalizeDifyPlan(result.plan, profile), meta: result.meta };
    }
    if (result.meta.engine !== 'rule' || !isValidLocalPlan(result.plan)) throw new Error('本地回退规划结构无效');
    return result;
  } catch {
    return localResult(profile, engine, true);
  }
}