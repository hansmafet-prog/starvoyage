# 星航 StarVoyage · 学业生涯智能导航

华为开发者大赛桂电站智能体创新赛参赛项目（桂林电子科技大学「你还爱我对不队」）。v0.4 以全新品牌「星航」与吉祥物「桂小星」重做全部体验：进场动画、极光星野视觉、八大功能舱位，AI 大脑改为**直连 OpenAI 兼容大模型接口（默认华为云 MaaS）**，流式回答；未配置密钥或断网时自动回退本地规则引擎，答辩演示永不掉线。v0.3「知涯」（Tabler + Dify）作为历史版本保留在仓库中。

## v0.4 功能

- 本地账号登录：注册、登录、头像个人中心和退出登录；密码使用 scrypt 加盐哈希，会话使用随机令牌与 HttpOnly Cookie。
- 云端同步：规划、打卡、复盘、聊天、主题和课表随账号保存，换设备登录可恢复；未登录仍可使用本机模式。
- DOCX 课表：上传学校导出的学生课表，解析学院、专业、课程、课程代码、周次和节次，用户确认后用于规划。
- 学校通知：聚合桂电官网通知公告与学术信息，按竞赛、就业、学术、教务分类，提供摘要和原通知链接。
- 进场动画：校徽抬头问候 →  typewriter 介绍 → 功能 chips 逐一点亮 → 进入主界面；可跳过、可重播。
- 品牌与视觉：吉祥物桂小星（桂花天线 + 星轨徽章）、极光渐变 + 玻璃拟态 + 星野粒子 + 彩带庆祝；深浅色切换；移动端自适应。
- 顶栏固定展示桂林电子科技大学校徽与校名。
- AI 生涯顾问：SSE 流式对话，保研/就业/考公/出国/竞赛/学习方法快捷提问。
- 智能学习规划：大模型生成 12 周航线（现状分析、优先课程精力环、三阶段时间线、周节奏模板、风险提醒），结构容错补齐。
- 四年路线图：就业/读研/考公/出国/创业五条航线的学期里程碑 + 全年赛事证书窗口日历，可一键让 AI 个性化。
- 任务打卡：XP / 连击 / 等级环，取消勾选扣回防刷分，升级彩带。
- 每周复盘：状态标签 + 文本记录 + AI 流式点评 + 历史回看。
- 方向探索：五条毕业航线投入产出对比条，一键跳转顾问深聊。
- 专注番茄钟：25/5/50 分钟环形计时，完成轮次 +5 XP。
- 数据本机 localStorage 保存，支持导出 / 导入 JSON、打印 / 保存 PDF。

## 环境与启动

服务端零第三方依赖，Node.js 18+ 即可运行（开发跑测试需 Node 22.3+，因使用内置 mock.module）。

```bash
npm run dev          # 星航 v0.4，默认 http://127.0.0.1:4174
npm run dev:v3       # 历史版本知涯 v0.3，http://127.0.0.1:4173
```

指定端口：`PORT=8080 npm run dev`（Windows PowerShell：`$env:PORT=8080; npm run dev`）。

## 大模型配置（可选）

密钥只读服务端环境变量，绝不进入前端、响应或仓库：

```dotenv
MAAS_API_KEY=你的密钥
MAAS_BASE_URL=https://maas.qianwenaiapi.com/compatible-mode/v1
MAAS_MODEL=qwen-plus
```

- 接口为 OpenAI 兼容 `POST {MAAS_BASE_URL}/chat/completions`，因此任何兼容服务商（华为云 MaaS、DeepSeek 官方、SiliconFlow 等）只需改这三个变量。
- `/api/chat` 以 SSE 流式转发；`/api/plan` 非流式取 JSON，60 秒超时。
- 未配置密钥、非 2xx、超时或 JSON 无效时：聊天回退本地顾问话术逐字输出，规划回退 `src/planner.js` 规则引擎，页面明确标注引擎来源。
- 服务器侧用 systemd drop-in 注入（`/etc/systemd/system/zhiya.service.d/maas.conf`，权限 600），改后 `daemon-reload && restart zhiya`。

## 本地与云端数据

| 内容 | 保存方式 |
| --- | --- |
| 规划库、打卡、XP/连击、复盘、聊天、番茄钟、主题 | 本机 `xinghang_v1`，登录后同步到账号 |
| DOCX 课表 | 上传后仅保存解析文本、课程和安排，不保存原始文件 |
| 账号密码 | 服务端 scrypt 加盐哈希，不保存明文 |
| 登录会话 | 服务端保存令牌 SHA-256 哈希，浏览器仅保存 HttpOnly Cookie |

Linux 云端数据默认写入 `/var/lib/zhiya`，本机开发写入项目 `.data/`，可通过 `ZHIYA_DATA_DIR` 修改。每用户独立 JSON 文件采用原子写入，部署 Git 更新不会清空该目录。正式环境应配置 HTTPS 并设置 `COOKIE_SECURE=true`。

登录时，云端为空会自动上传当前本机数据；云端已有内容则下载到当前设备。后续修改防抖同步，头像个人中心可查看同步状态、上传课表和退出登录。退出不会删除本机或云端数据。

## 自动化检查

```bash
npm test
npm run check
```

当前测试集共 97 项，覆盖历史功能、星航服务端、DOCX 结构与损坏文件校验、账号密码哈希、会话和用户状态恢复。另使用真实 DOCX、第二设备登录恢复和 Edge 浏览器验证注册头像、课表上传、个人中心、通知筛选与 390px 移动布局。

## 部署

华为云 Flexus（华南-广州，2核2G，Ubuntu 24.04）+ systemd + nginx：

- 服务：`zhiya.service` → `node /opt/zhiya/server-next.js`，PORT=4173。
- nginx 80 反代 4173；`/api/` 单独关闭缓冲并放宽读超时以支持 SSE。
- 手动部署：`/opt/zhiya` 为仓库克隆。改动合入 main 后 SSH 执行 `cd /opt/zhiya && git fetch -q origin main && git reset -q --hard origin/main && systemctl restart zhiya`，再 `curl -s http://127.0.0.1:4173/api/health` 验收；失败用 `git reflog` 找旧 hash 回滚。旧版备份 `/opt/zhiya.bak-*`。
- 一键脚本：仓库外 `deploy-zhiya.ps1`（上传全仓 → 重写 unit → restart → nginx 校验），仅用于 nginx/unit 等基础设施变更；日常代码更新走上面的手动部署命令。
- Docker 镜像构建星航最新版本，默认容器端口 4174，包含 `app-next/`、共享规则引擎、课程解析器和账号服务；`/var/lib/zhiya` 声明为数据卷用于保存用户数据。
- 通知接口 `GET /api/notices` 每 10 分钟缓存学校公开通知，支持 `?refresh=1` 手动刷新；官网不可用时会返回缓存或明确错误，不影响其他功能。

## 目录结构

```text
.
├── app-next/                   星航 v0.4 前端
│   ├── index.html              进场动画 + 八视图骨架
│   ├── css/app.css             设计系统（极光/玻璃/时间线/彩带）
│   ├── js/app.js               路由、流式聊天、规划渲染、打卡、复盘、番茄钟
│   ├── js/data.js              路线/赛事日历/方向对比等内容数据
│   └── assets/                 校徽、桂小星、主视觉（压缩后）
├── server-next.js              星航服务端（静态 + SSE chat + plan + health）
├── index.html / src/ / vendor/ 知涯 v0.3 历史版本（Tabler + Dify）
├── server.js                   v0.3 服务端
├── docs/                       开发过程、部署指南、Dify 配置（历史）
├── Dockerfile                  v0.3 镜像
├── .env.example
└── tests/                      82 项测试
```

## 第三方许可与素材

| 资源 | 许可 | 说明 |
| --- | --- | --- |
| Tabler UI / Icons（v0.3 历史版本） | MIT | `vendor/tabler/LICENSE`、`vendor/tabler/icons/LICENSE` |
| 桂小星形象、星航主视觉 | 团队自有 | AI 生成素材，仅本项目使用 |
| 桂林电子科技大学校徽 | 版权归学校 | 仅本校学生参赛展示用途 |

## 迭代记录

### v0.1.0

完成首页、信息填写、规则规划、示例数据、打印和 8 个规则测试，基线提交为 `437e893`。

### v0.2.0

新增多规划、本地保存、任务打卡、本周复盘、课程提取、可选模型接口、Docker 和过程文档，形成完整学习管理闭环。

### v0.3.0

使用本地 Tabler 重做全部页面，增加暗色模式、Dify 智能体工作流、规划结构容错、streak 与 XP，并保持断网演示和无密钥回退能力。

### v0.4.0

品牌升级为星航 StarVoyage：进场动画、吉祥物桂小星、校徽抬头、极光星野视觉与八大功能舱位；AI 大脑由 Dify 工作流改为大模型 API 直连（SSE 流式），保留本地规则兜底；新增路线图、赛事日历、方向探索、番茄钟与数据迁移。

### v0.4.3

修复自定义目标误回退为就业、聊天刷新角色错乱、空规划误保存和课程表未真正提取等问题；增加浏览器端离线规则回退、MaaS 配置加载、规划完整性校验与动态模型文案，Docker 默认部署切换为 v4，并统一 Node.js 版本和配置说明。

### v0.5.0

新增本地账号注册登录、头像个人中心、跨设备云端同步、学校 DOCX 课表结构化解构与上传，以及桂电官网通知分类摘要和原链接聚合。账号密码使用 scrypt 加盐哈希，会话使用随机令牌与 HttpOnly Cookie；Linux 数据默认持久化到 `/var/lib/zhiya`。

## 团队协作

- `main` 为稳定分支，不直接推送未审核业务代码。
- 新功能从最新 `main` 创建 `feat/` 分支，修复使用 `fix/` 分支。
- 提交后通过 GitCode MR 审核合入。
- 不提交 `.env`、真实密钥、令牌、本地配置或仓库外 DSL 文件。