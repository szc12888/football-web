# Web 开发课程项目

这是一个用于 Web 全栈开发课程的 npm workspaces 单仓库：足球赛事信息服务平台。串起 Next.js、Tailwind CSS、Midway.js、SQLite、OpenAPI、自动化测试和容器化部署。

## 功能特性

- **赛事浏览（游客免登录）**：赛程与比赛详情、积分榜（三级排序 + 并列排名）、淘汰赛对阵图（点球决胜高亮）、球队与球员档案、世界杯真实赛果演示数据
- **用户能力（注册登录）**：收藏比赛/球队、赛果比分预测（开赛后锁定、命中统计）、比赛评论互动、个人中心（头像上传、资料修改、竞猜数据）
- **管理员能力**：比赛结果录入（单向状态机 + 操作留痕）、球队/球员/赛事管理、文件批量导入、每场首发维护
- **工程化**：Spec → OpenAPI 契约 → 实现 → 测试全链路追溯、自动化测试（后端 HTTP 契约测试 + 前端组件测试 + E2E）、Docker Compose 容器化部署、MCP 工具接入（Agent 可调用）

## 技术栈

- 前端：Next.js 16、React 19、TypeScript、Tailwind CSS 4
- 后端：Midway.js 4、Koa、TypeScript
- 数据库：Node.js 内置 SQLite
- 工程化：npm workspaces、Prettier、ESLint、GitHub Actions、Docker Compose

## 快速开始

环境要求：Node.js 24.14.1 及以上、npm 11 及以上。

```bash
npm install
cp .env.example .env
npm run dev
```

启动后访问：

- Web 页面：http://localhost:3000
- 后端健康检查：http://localhost:7001/api/health
- API 契约：`contracts/openapi.yaml`

前端通过同源 `/api/*` 与 `/uploads/*` 路径代理后端，因此浏览器端不需要额外配置 CORS。

## Docker 部署

环境要求：Docker Desktop（含 Compose v2+）。容器内为 Linux（linux/amd64），Windows 宿主机可直接构建运行。

```bash
docker compose -f infra/compose.yaml up -d --build
```

一条命令完成构建并启动前后端双容器（`--build` 在镜像不存在或 Dockerfile 变更时隐式重建）。

启动后访问：

- Web 页面：http://localhost:3000
- 后端健康检查：http://localhost:3000/api/health（经前端同源代理）
- 演示账号：管理员 `admin` / `admin12345`；普通用户 `alice` / `alice12345`

常用运维命令：

```bash
docker compose -f infra/compose.yaml ps          # 查看健康状态
docker compose -f infra/compose.yaml logs -f     # 查看日志
docker compose -f infra/compose.yaml down        # 停止（数据保留在命名卷）
```

- SQLite 数据由命名卷 `course-data` 持久化，挂载于容器内 `/app/backend/data`；`down` 不会删除数据，`down -v` 才会清空。查看宿主位置：`docker volume inspect course-data`
- 镜像内置演示数据（48 队世界杯赛果、用户、球队球员大名单），首次启动自动建库灌数据，开箱即用
- 生产环境：密钥与数据库路径一律经环境变量注入（见 `.env.example`），不写入构建产物
- 评审/离线交付使用**镜像产物包**（无需构建、无需网络）：见 [docs/release-package.md](docs/release-package.md)；下载位置：GitHub Release [v1.0.0](https://github.com/szc12888/football-web/releases/tag/v1.0.0) 或网盘 [待填写]（验收前填入）

## 常用命令

```bash
npm run dev           # 同时启动前端与后端
npm run build         # 构建全部工作区
npm run test          # 运行全部测试
npm run lint          # 运行静态检查
npm run format        # 格式化代码与文档
npm run check         # 执行 lint、test 和 build
npm run check:env     # 检查本地 Node/npm 环境
```

也可以只操作一个工作区：

```bash
npm run dev --workspace frontend
npm run dev --workspace backend
```

## 目录说明

```text
.
├── frontend/          # Next.js 用户界面
├── backend/           # Midway.js API 与 SQLite 数据访问
├── specs/             # 需求与验收标准
├── contracts/         # OpenAPI 等跨端契约
├── docs/              # Agent 接入文档与开发记录（计划、设计稿）
├── scripts/           # 本地开发脚本
├── infra/             # Docker 等部署配置
├── .github/           # CI 工作流
└── .cursor/           # 编辑器项目规则
```

开始功能开发前先阅读 [Spec 编写规范](specs/README.md)；涉及 HTTP 时同时阅读 [Contract 编写规范](contracts/README.md)。

## Agent / MCP 接入

项目内置 stdio MCP 服务器（`scripts/football-mcp.mjs`），封装 17 个工具（赛事浏览等公开工具 + 预测 / 评论 / 收藏等需登录的工具），Agent（opencode、Claude Code、Codex 等）可通过自然语言直接调用后端能力。

- 接入文档：[docs/agent/009-mcp.md](docs/agent/009-mcp.md)（前置条件、凭据注入、三客户端配置示例、工具清单、错误码与安全边界）
- 客户端配置示例：[docs/agent/opencode.football.example.json](docs/agent/opencode.football.example.json)（照抄合并进自己的 opencode.json 即可连通）
- Web 帮助页：启动后访问 `/help/mcp` 可在线查看工具表与调用示例
- 冒烟测试：`npm run test:mcp`（6 用例，spawn 真实后端验证）

## 课程交付材料

- **功能演示录屏**：浏览器核心路径录屏（浏览赛程 → 登录 → 比分预测 → 赛后评论）与 Agent 调用录屏（MCP 自然语言调用）。视频文件位置与访问地址：[待补充——文件/链接将在验收前填入]
- **x64 镜像产物包**：`linux/amd64` 双容器镜像（frontend + backend）+ 演示数据库 + 资源文件打包，评审无需自行构建即可运行。本机路径：`deliverable/football-deliverable.tar`（内含 `worldcup-images.tar`、`course-demo.sqlite`、`INSTALL.txt`，加载说明见包内文件）；网盘下载链接：[待补充——验收前填入]
- **处理报告**：
  - 性能问题排查报告：[docs/reports/performance-analysis.md](docs/reports/performance-analysis.md)（发现 → 定位 → 解决 → 同条件验证）
  - 竞态资源分析报告：[docs/reports/race-condition-analysis.md](docs/reports/race-condition-analysis.md)（场景 → 风险 → 机制 → 并发测试）
- **课程评审清单**：根目录 [README.txt](README.txt)（纯文本：仓库地址、一条命令启动、挂载说明、访问地址、演示账号）

## 环境变量

本地开发可直接运行，不设置也能启动（配置层有默认值兜底）。需要覆盖时，复制 `.env.example` 为 `.env` 并按 shell 方式加载：

- Linux/macOS：`set -a && source .env && set +a` 后运行 `npm run dev`
- Windows PowerShell：`.\scripts\load-env.ps1` 后运行 `npm run dev`（UTF-8 安全；若本机执行策略为 Restricted 拦截脚本，先执行 `Set-ExecutionPolicy -Scope Process Bypass`；若已配置本机 profile，也可直接使用 `Load-EnvFile`）
- Windows cmd：`for /f "tokens=1,* delims==" %a in ('findstr /b /v "^#" ".env"') do set "%a=%b"` 后运行 `npm run dev`（findstr 负责过滤 `#` 注释行；空值行会置空变量，不影响）
- Docker 部署：`docker compose` 自动读取根目录 `.env`，无需手动加载

| 变量                            | 默认值                      | 说明                                                                    |
| ------------------------------- | --------------------------- | ----------------------------------------------------------------------- |
| `BACKEND_PORT`                  | `7001`                      | 后端监听端口                                                            |
| `DATABASE_PATH`                 | `./data/course-demo.sqlite` | SQLite 数据库文件路径                                                   |
| `COOKIE_SIGN_KEY`               | `football-dev-key`          | 会话 cookie 签名密钥。生产必须设置为 32+ 随机字符（默认值仅限本地演示） |
| `AUTH_RATE_LIMIT`               | `30`                        | 登录/注册 IP 限流阈值（次/分钟），调低可防在线爆破                      |
| `SESSION_TTL_SECONDS`           | `604800`                    | 会话有效期（秒）                                                        |
| `MCP_BACKEND_URL`               | `http://127.0.0.1:7001`     | MCP 工具连接的后端地址                                                  |
| `MCP_USERNAME` / `MCP_PASSWORD` | 空                          | MCP 登录类工具的演示账号凭据，生产必须替换                              |

不要提交 `.env`、数据库文件或密钥。
