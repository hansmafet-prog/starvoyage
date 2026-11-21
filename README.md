# 知涯 · 学业规划助手

华为开发者大赛桂电站智能体创新赛参赛项目。v0.3 使用 Tabler 重构前端，接入 Dify 智能体工作流，并保留完整的本地规则回退、规划管理和任务打卡能力。

## v0.3 功能

- Tabler 卡片、徽章、进度条和时间线组件，覆盖首页、三步表单、结果页和独立规划列表页。
- Tabler CSS、JavaScript 和所需 SVG 图标全部位于 `vendor/`，断网也能演示，不依赖 CDN。
- 浅色／暗色模式切换，主题选择保存在本机，移动端自适应。
- 优先调用 Dify `/workflows/run`，30 秒超时、未配置或调用失败时自动使用本地规则。
- Dify 返回字段缺失时，使用规则规划补齐必要结构。
- 多份规划保存、切换、删除，表单草稿、任务勾选和本周复盘刷新恢复。
- 培养方案／课表文本课程提取，保留手动修改。
- 本地学习 streak 与 XP：每个唯一任务首次完成奖励 10 XP，每 100 XP 升一级。
- 取消后重新勾选不会重复发 XP，不需要账号或后端数据库。

## 环境与启动

要求 Node.js 22.3 或更高版本，无第三方 npm 运行依赖，不需要执行 `npm install`。

```bash
npm run dev
```

访问：

```text
http://127.0.0.1:4173
```

指定端口：

```bash
npm run dev -- --port 3000
```

## Dify 配置

复制环境变量示例：

```powershell
Copy-Item .env.example .env
```

Ubuntu／macOS：

```bash
cp .env.example .env
```

配置：

```dotenv
DIFY_API_KEY=你的真实密钥
DIFY_BASE_URL=https://api.dify.ai/v1
```

- `DIFY_API_KEY` 为必填项，只读取服务端 `process.env`，不进入前端代码、响应或 Git 仓库。
- `DIFY_BASE_URL` 可省略，默认 `https://api.dify.ai/v1`。
- 服务端请求地址为 `POST {DIFY_BASE_URL}/workflows/run`，使用 blocking 模式和 30 秒超时。
- 未配置密钥、请求失败、超时、工作流未成功或输出 JSON 无效时，页面提示“AI 暂不可用，已用本地规则生成”。

工作流 inputs 全部使用字符串：

| 字段 | 来源 | 必填 |
| --- | --- | --- |
| `courses` | 当前主要课程 | 是 |
| `goal` | 目标方向 | 是 |
| `grade` | 年级 | 否 |
| `weekly_hours` | 每周可投入时间，服务端转成字符串 | 否 |
| `weaknesses` | 当前成绩或薄弱课程 | 否 |

`data.status === "succeeded"` 时读取 `data.outputs.plan` 并再次解析 JSON。结构约定：

```json
{
  "analysis": {},
  "priorities": [],
  "phases": [{"weeks": "第1-2周", "focus": "补基础", "tasks": []}],
  "weekly_template": {},
  "risks": []
}
```

完整配置与排错步骤见 [Dify 工作流配置](docs/Dify%20工作流配置.md)。DSL 备份位于仓库外 `dify-dsl/知涯学业规划v2.ifpkg`，可在 Dify“导入应用”恢复，不随项目代码提交。

## 本地数据

| 内容 | localStorage 键 |
| --- | --- |
| 多份规划、任务与复盘 | `zhiya.planner.v2` |
| 表单草稿 | `zhiya.planner.draft.v2` |
| XP、streak 与已奖励任务 | `zhiya.gamification.v1` |
| 界面主题 | `zhiya.theme` |

数据仅存在于当前浏览器，清除网站数据会删除记录。选择 AI 生成时，规划所需字段会经本项目服务端发送至 Dify；本地规则回退不调用外部服务。

## 自动化检查

```bash
npm test
npm run check
```

v0.3 验证基线为 74 项测试全部通过，Node.js 内置覆盖率报告的整体行覆盖率为 98.01%、分支覆盖率为 93.69%。

测试覆盖原有规划规则、本地存储、课程提取、Dify 请求与回退、规划结构容错、游戏化和静态资源访问控制。

## Docker

```bash
docker build -t zhiya-planner:0.3.0 .
docker run -d --name zhiya-planner --restart unless-stopped -p 8080:4173 --env-file .env -e HOST=0.0.0.0 zhiya-planner:0.3.0
```

不使用 Dify 时可省略 `--env-file .env`。镜像包含全部 Tabler 本地资源，服务器部署步骤继续参考 `docs/华为云部署指南.md`，镜像标签替换为 `0.3.0`。

## 目录结构

```text
.
├── index.html                    Tabler 页面结构
├── src/
│   ├── app.js                    分步表单、结果、规划库、主题与打卡交互
│   ├── api.js                    Dify 优先请求与前端本地回退
│   ├── plan-normalizer.js        Dify JSON 结构容错
│   ├── gamification.js           streak、XP 和等级
│   ├── storage.js                多规划与草稿持久化
│   ├── course-parser.js          培养方案课程提取
│   ├── planner.js                本地规则规划引擎
│   ├── styles.css                Tabler 项目定制样式
│   └── server/
│       ├── model-provider.js     Dify 工作流与旧模型兼容适配器
│       └── planner-service.js    引擎选择与回退
├── vendor/tabler/                本地 CSS、JS、SVG 图标和 MIT 许可
├── docs/Dify 工作流配置.md
├── Dockerfile
├── .env.example
└── tests/
```

## 第三方许可

| 资源 | 版本 | 许可 | 本地许可文件 |
| --- | --- | --- | --- |
| Tabler UI (`@tabler/core`) | 1.7.5 | MIT | `vendor/tabler/LICENSE` |
| Tabler Icons (`@tabler/icons`) | 3.52.0 | MIT | `vendor/tabler/icons/LICENSE` |

仅复制核心 `dist` CSS、JS 和实际使用的 21 个 SVG 图标，没有复制 Tabler 演示站插件。页面页脚保留许可声明和本地许可证链接。

## 迭代记录

### v0.1.0

完成首页、信息填写、规则规划、示例数据、打印和 8 个规则测试，基线提交为 `437e893`。

### v0.2.0

新增多规划、本地保存、任务打卡、本周复盘、课程提取、可选模型接口、Docker 和过程文档，形成完整学习管理闭环。

### v0.3.0

使用本地 Tabler 重做全部页面，增加暗色模式、Dify 智能体工作流、规划结构容错、streak 与 XP，并保持断网演示和无密钥回退能力。

## 团队协作

- `main` 为稳定分支，不直接推送未审核业务代码。
- 新功能从最新 `main` 创建 `feat/` 分支，修复使用 `fix/` 分支。
- 提交后通过 GitCode MR 审核合入。
- 不提交 `.env`、真实 Dify 密钥、令牌、本地配置或仓库外 DSL 文件。