import { generatePlan } from '../planner.js';
import { generateModelPlan, hasDifyConfiguration, hasModelConfiguration, runDifyWorkflow } from './model-provider.js';

const difyFallbackMessage = 'AI 暂不可用，已用本地规则生成';

export async function createPlan(profile, requestedEngine = 'rule', env = process.env) {
  const engine = requestedEngine === 'model' || requestedEngine === 'dify' ? requestedEngine : 'rule';
  const basePlan = generatePlan(profile);
  if (engine === 'rule') {
    return {
      plan: basePlan,
      meta: { engine: 'rule', requestedEngine: 'rule', fallback: false, message: '当前为本地规则生成' }
    };
  }

  if (engine === 'dify') {
    if (!hasDifyConfiguration(env)) {
      return {
        plan: basePlan,
        meta: { engine: 'rule', requestedEngine: 'dify', fallback: true, message: difyFallbackMessage }
      };
    }
    try {
      const plan = await runDifyWorkflow(profile, env);
      return {
        plan,
        meta: { engine: 'dify', requestedEngine: 'dify', fallback: false, message: '当前由 Dify 智能体工作流生成' }
      };
    } catch {
      return {
        plan: basePlan,
        meta: { engine: 'rule', requestedEngine: 'dify', fallback: true, message: difyFallbackMessage }
      };
    }
  }

  if (!hasModelConfiguration(env)) {
    return {
      plan: basePlan,
      meta: { engine: 'rule', requestedEngine: 'model', fallback: true, message: '模型服务未配置，当前为本地规则生成' }
    };
  }
  try {
    const plan = await generateModelPlan(profile, basePlan, env);
    return {
      plan,
      meta: { engine: 'model', requestedEngine: 'model', fallback: false, message: '当前由华为云大模型增强生成' }
    };
  } catch {
    return {
      plan: basePlan,
      meta: { engine: 'rule', requestedEngine: 'model', fallback: true, message: '模型服务暂不可用，当前为本地规则生成' }
    };
  }
}