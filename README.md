# Football Hub 足球赛事信息服务平台

一个开箱即用的足球赛事信息服务平台：赛程浏览、积分榜、淘汰赛对阵图、球队与球员档案、比分预测、比赛评论、收藏与个人中心，覆盖游客、注册用户、管理员三种角色。内置 2026 世界杯 48 队真实赛果演示数据（含加时与点球决胜）。

全 TypeScript 单仓库（npm workspaces）：前端 Next.js 16 + Tailwind CSS 4，后端 Midway.js 4 + SQLite，契约驱动开发（OpenAPI 为 HTTP 边界唯一真相源），自动化测试与 Docker 容器化开箱即用。

## 功能特性

**公开浏览（游客免登录）**

- 赛事列表与详情：赛程按阶段/球队/状态筛选、比赛 ID 直达搜索
- 积分榜：积分计算、三级排序、并列排名（小组赛阶段）
- 淘汰赛对阵图：数据驱动树状布局，胜者晋级路径高亮，点球决胜单独标注
- 球队与球员：48 队真实名单（1248+ 名球员、首发/替补、号码/位置/照片）、球队近期战绩与多赛事归属
- 每场首发：小组赛 72 场真实首发名单，位置分组展示

**用户能力（注册登录后）**

- 收藏比赛与球队，个人收藏夹集中管理
- 比分预测：开赛前提交/修改，开赛后锁定；完赛后自动比对命中（含加时最终比分，点球不计入），方向猜对单独提示
- 比赛评论互动（1-500 字，软删除留痕）
- 个人中心：头像上传（类型/大小白名单校验）、昵称/简介修改、密码修改、竞猜数据统计（命中/未中/待定）

**管理员能力**

- 比赛结果录入：`scheduled → in_progress → finished` 单向状态机，操作留痕（操作人 + 时间）
- 赛事/球队/球员全生命周期管理：新建、编辑、删除（引用保护）、赛事内球队管理
- 每场首发维护（每队 11 人，开赛后锁定）
- 文件批量导入：赛事/球队/球员/比赛四种类型，事务化整体校验，逐条错误提示

**工程与平台**

- 契约驱动：`contracts/openapi.yaml` 为 HTTP 边界唯一真相源，前后端按同一契约实现
- 并发一致性：预测场景四层防护（数据库唯一约束 + 事务 + 开赛时间条件校验 + 前端防重复提交），附并发压测脚本与报告
- 可观测性：统一错误信封（code/message）、`requestId` 串联单次请求全部日志、结构化请求日志
- 容器化：Docker Compose 双容器（backend + frontend standalone），命名卷持久化，健康检查，离线镜像产物包
- Agent 接入：内置 stdio MCP 服务器（17 个工具），opencode / Claude Code / Codex 均可配置调用

## 技术栈

- 前端：Next.js 16（App Router，RSC 优先）、React 19、TypeScript、Tailwind CSS 4
- 后端：Midway.js 4（Koa）、TypeScript
- 数据库：Node.js 内置 SQLite（零外部依赖）
- 测试：Vitest（组件/单元）、node:test（后端 HTTP 契约）、Playwright（E2E）
- 工程化：npm workspaces、Prettier、ESLint、GitHub Actions、Docker Compose

## 快速开始（本地开发）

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

前端通过同源 `/api/*` 与 `/uploads/*` 路径代理后端，浏览器端无需配置 CORS。首次启动自动建库并灌入演示数据（48 队世界杯赛果 + 演示账号 + 球队球员大名单），开箱即用。

**演示账号**：管理员 `admin` / `admin12345`；普通用户 `alice` / `alice12345`

## Docker 部署

环境要求：Docker Desktop（含 Compose v2+）。镜像为 linux/amd64，Windows / macOS / Linux 宿主机均可直接构建运行。

```bash
docker compose -f infra/compose.yaml up -d --build
```

一条命令完成构建并启动前后端双容器（首次拉取基础镜像需要联网；已有镜像时用 `up -d --no-build` 可离线启动）。

常用运维命令：

```bash
docker compose -f infra/compose.yaml ps          # 查看健康状态
docker compose -f infra/compose.yaml logs -f     # 查看日志
docker compose -f infra/compose.yaml down        # 停止（数据保留在命名卷）
```

- SQLite 数据由命名卷 `course-data` 持久化，挂载于容器内 `/app/backend/data`；`down` 不删数据，`down -v` 才清空。查看宿主位置：`docker volume inspect course-data`
- 镜像内置演示数据，首次启动自动建库，开箱即用
- 生产环境：密钥与数据库路径一律经环境变量注入（见 `.env.example`），不写入构建产物

**离线部署（无需网络与构建）**：从 GitHub [Release v1.0.2](https://github.com/szc12888/football-web/releases/tag/v1.0.2) 下载镜像产物包（`worldcup-images.tar` + `course-demo.sqlite`），详见 [docs/release-package.md](docs/release-package.md)：

```bash
docker load -i worldcup-images.tar
docker compose -f infra/compose.yaml up -d
```

## 演示数据

- **2026 世界杯真实赛果**：48 队、12 组 72 场小组赛 + 32 场淘汰赛，全部含真实比分（含加时最终比分）与 4 场点球决胜
- **真实球员大名单**：48 队 × 26 人（1248 人），小组赛首战首发标记；72 场小组赛真实首发名单
- **两个虚构演示队**：`红狼` 与 `蓝鹰`，用于管理员功能演示（结果录入、首发维护、球员管理）

数据仅用于功能演示，比分与名单来源为公开赛事资料。

## 测试

```bash
npm run test          # 全部测试（后端 + 前端）
npm run test --workspace backend     # 后端 HTTP 契约测试（spawn 真实服务 + fetch）
npm run test --workspace frontend    # 前端组件/单元测试（Vitest）
npm run test:e2e --workspace frontend  # 浏览器 E2E（Playwright，串行）
npm run check         # 门禁：lint + test + build 串行执行
```

- 后端测试直接 spawn 编译后的真实服务并走 HTTP 断言，覆盖成功/边界/错误路径，逐条对应 Spec 验收标准
- 并发场景（预测防重复）有独立脚本：`scripts/concurrency-prediction.mjs`（10 并发同用户同比赛 → 数据库仅 1 条）
- 详细报告：性能排查与竞态分析见 [docs/reports](docs/reports/)
- 门禁全绿截图（`npm run check`）：

<details>
<summary>构建 / 前端测试 / 后端测试（点击展开）</summary>

<img src="docs/build_test.png" width="700" alt="npm run check 构建阶段">

<img src="docs/front_test.png" width="700" alt="前端测试 276/276">

<img src="docs/back_test.png" width="700" alt="后端测试 181/181">

</details>

（图片文件在 `docs/` 下）

## 常用命令

```bash
npm run dev           # 同时启动前端与后端
npm run build         # 构建全部工作区
npm run lint          # 运行静态检查
npm run format        # 格式化代码与文档
npm run check         # 门禁：lint、test、build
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
├── frontend/          # Next.js 用户界面（App Router + RSC）
├── backend/           # Midway.js API 与 SQLite 数据访问
├── specs/             # 功能规格与验收标准（含编写规范）
├── contracts/         # OpenAPI 契约（HTTP 边界唯一真相源）
├── docs/              # 架构文档、工程报告、Agent 接入文档
├── scripts/           # 开发脚本（MCP 服务器、数据生成、并发压测等）
├── infra/             # Docker Compose 与 Dockerfile
├── .github/           # CI 工作流
└── .cursor/           # 编辑器项目规则
```

开始功能开发前先阅读 [Spec 编写规范](specs/README.md)；涉及 HTTP 时同时阅读 [Contract 编写规范](contracts/README.md)。

## Agent / MCP 接入

项目内置 stdio MCP 服务器（`scripts/football-mcp.mjs`），封装 17 个工具（赛事浏览等公开工具 + 预测 / 评论 / 收藏等需登录工具），Agent（opencode、Claude Code、Codex 等）可通过自然语言直接调用后端能力。

- 接入文档：[docs/agent/009-mcp.md](docs/agent/009-mcp.md)（前置条件、凭据注入、三客户端配置示例、工具清单、错误码与安全边界）
- 客户端配置示例：[docs/agent/opencode.football.example.json](docs/agent/opencode.football.example.json)
- Web 帮助页：启动后访问 `/help/mcp` 在线查看工具表与调用示例

## 版本记录

- **v1.0.2**：修复移动端 Header 横向溢出（375px 视口折叠为汉堡菜单）；admin 比赛页开赛时间改为北京时间显示（此前直显 UTC 早 8 小时）；新增中文 404 页与站点图标（favicon）。
- **v1.0.1**：首次发布镜像产物包与演示视频。
- **v1.0.0**：功能验收基线（项目全功能交付）。

## 演示视频

- 浏览器核心功能演示（浏览 → 登录 → 预测 → 评论 → 管理员功能）：[web-demo.mp4](https://github.com/szc12888/football-web/releases/download/v1.0.2/web-demo.mp4)
- Agent 调用演示（MCP 自然语言调用后端）：[mcp-demo.mp4](https://github.com/szc12888/football-web/releases/download/v1.0.2/mcp-demo.mp4)
- 网盘备用：[百度网盘](https://pan.baidu.com/s/1JO8TBObkTz_aNre2A8_RNQ)（提取码 ic83）

## 环境变量

本地开发可直接运行（配置层有默认值兜底）。需要覆盖时，复制 `.env.example` 为 `.env` 并按 shell 方式加载：

- Linux/macOS：`set -a && source .env && set +a` 后运行 `npm run dev`
- Windows PowerShell：`.\scripts\load-env.ps1` 后运行 `npm run dev`
- Windows cmd：`for /f "tokens=1,* delims==" %a in ('findstr /b /v "^#" ".env"') do set "%a=%b"` 后运行 `npm run dev`
- Docker 部署：`docker compose` 自动读取根目录 `.env`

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

## 文档

- [系统架构](docs/architecture.md)：分层架构（Controller / Service / ORM / Middleware）、鉴权与会话、并发一致性设计
- [性能问题排查报告](docs/reports/performance-analysis.md)：发现 → 定位 → 解决 → 同条件验证
- [竞态资源分析报告](docs/reports/race-condition-analysis.md)：场景 → 风险 → 机制 → 并发测试
- [API 契约](contracts/openapi.yaml)：全部 HTTP 接口的请求/响应/错误结构

## 许可

MIT License，见 [LICENSE](LICENSE)。
