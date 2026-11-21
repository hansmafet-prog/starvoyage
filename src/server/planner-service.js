import { generatePlan } from '../planner.js';
import { generateModelPlan, hasModelConfiguration } from './model-provider.js';

export async function createPlan(profile, requestedEngine = 'rule', env = process.env) {
  const engine = requestedEngine === 'model' ? 'model' : 'rule';
  const basePlan = generatePlan(profile);
  if (engine === 'rule') {
    return {
      plan: basePlan,
      meta: { engine: 'rule', requestedEngine: 'rule', fallback: false, message: '当前为本地规则生成' }
    };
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