# 知涯 · Dify 工作流配置

## 调用链路

```text
浏览器表单
  → POST /api/plan（本项目服务端）
  → POST {DIFY_BASE_URL}/workflows/run
  → Dify blocking 执行完成
  → data.outputs.plan（JSON 字符串）
  → 服务端解析后返回浏览器
  → 前端容错渲染
```

`DIFY_API_KEY` 只存在于服务器环境变量中。浏览器不知道密钥，也不会直接接触 `.env`。

## 工作流输入

服务端固定发送以下 inputs，全部转换成字符串：

| inputs 字段 | 来源 | 说明 |
| --- | --- | --- |
| `courses` | 当前主要课程 | 必填，保留原始分隔文本 |
| `goal` | 目标方向 | 必填，例如升学、就业、竞赛 |
| `grade` | 年级 | 可选，例如大二 |
| `weekly_hours` | 每周可投入时间 | 可选，例如 `12` |
| `weaknesses` | 当前成绩或薄弱课程 | 可选 |

实际请求格式：

```json
{
  "inputs": {
    "courses": "高等数学、数据结构、大学英语",
    "goal": "就业",
    "grade": "大二",
    "weekly_hours": "12",
    "weaknesses": "数据结构算法题不够熟练"
  },
  "response_mode": "blocking",
  "user": "zhiya-web"
}
```

请求头：

```text
Authorization: Bearer {DIFY_API_KEY}
Content-Type: application/json
```

## 工作流输出

工作流应以 `succeeded` 结束，并在 `outputs.plan` 中输出 **JSON 字符串**，不是 Markdown 代码块，也不要在字符串外添加解释。

解析后的结构约定：

```json
{
  "analysis": "当前课程基础与就业目标之间存在算法实践差距。",
  "priorities": [
    {"name": "数据结构", "reason": "算法基础需要加强", "action": "完成专项练习", "weeklyHours": 4}
  ],
  "phases": [
    {"weeks": "第1-2周", "focus": "校准与补基础", "tasks": ["梳理知识框架", "完成基础诊断", "固定学习时段"]},
    {"weeks": "第3-6周", "focus": "专项突破", "tasks": ["专项练习", "完成小项目", "双周复盘"]},
    {"weeks": "第7-12周", "focus": "综合应用", "tasks": ["综合自测", "模拟面试", "总结下一阶段"]}
  ],
  "weekly_template": "课程学习60%，目标实践25%，复盘15%。",
  "risks": ["任务过多时优先保留一门核心课程"]
}
```

`analysis` 也允许对象数组，`priorities` 和 `phases` 的部分字段缺失时，前端会使用本地规则内容补齐。若 `outputs.plan` 不是有效 JSON，服务端直接回退到规则引擎。

## 服务端环境变量

`.env.example` 仅包含占位：

```dotenv
DIFY_API_KEY=
DIFY_BASE_URL=https://api.dify.ai/v1
```

本地开发可复制为 `.env` 后填写。服务器已有 systemd 环境变量注入时，应用直接读取 `process.env.DIFY_API_KEY` 和 `process.env.DIFY_BASE_URL`，不需要额外创建 `.env`。

修改 systemd 配置后需要重新加载并重启实际服务，例如：

```bash
sudo systemctl daemon-reload
sudo systemctl restart zhiya
```

服务名以服务器实际配置为准。不要把真实密钥写入仓库、Issue、MR 描述、截图或日志。

## 工作流恢复

团队已有 DSL 备份：

```text
仓库外路径：dify-dsl/知涯学业规划v2.ifpkg
```

在 Dify 控制台选择“导入应用”，恢复后核对输入字段、结束节点 `plan` 输出和 JSON 格式。该文件位于仓库外，不会随本项目提交。

## 验证步骤

### 无密钥回退

1. 保持 `DIFY_API_KEY` 为空。
2. 执行 `npm run dev`。
3. 填入示例并生成规划。
4. 页面应显示“AI 暂不可用，已用本地规则生成”，全部本地功能仍可使用。

### 有密钥 AI 链路

1. 在服务器或本机环境变量中注入真实密钥。
2. 重启项目。
3. 生成规划，结果页应显示“当前由 Dify 智能体工作流生成”。
4. 检查 phases 的 `weeks / focus / tasks`、`weekly_template` 和 `risks` 是否正确呈现。

也可直接调用本项目接口，无需在命令中提供密钥：

```bash
curl http://127.0.0.1:4173/api/plan -H "Content-Type: application/json" -d "{\"profile\":{\"courses\":\"高等数学、数据结构\",\"goal\":\"就业\",\"grade\":\"大二\",\"weeklyHours\":12,\"performance\":\"数据结构不熟练\"},\"engine\":\"dify\"}"
```

## 异常处理

以下情况自动回退，前端不展示密钥或服务端原始错误：

- 未配置 `DIFY_API_KEY`。
- 网络失败或超时（服务端 75 秒 / 浏览器 80 秒）。
- HTTP 非 2xx。
- `data.status` 不是 `succeeded`。
- `outputs.plan` 缺失、JSON 损坏或不是对象。

如果一直回退，按顺序检查 systemd 环境变量是否生效、工作流是否发布、inputs 是否匹配、输出是否为纯 JSON 字符串，以及服务器到 Dify 的网络是否可达。