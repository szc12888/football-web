# Web 开发课程项目

这是一个用于 Web 全栈开发课程的 npm workspaces 单仓库：足球赛事信息服务平台。串起 Next.js、Tailwind CSS、Midway.js、SQLite、OpenAPI、自动化测试和容器化部署。

- GitHub 仓库：https://github.com/szc12888/football-web.git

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
├── docs/              # 架构及课程资料
├── scripts/           # 本地开发脚本
├── infra/             # Docker 等部署配置
├── .github/           # CI 工作流
└── .cursor/           # 编辑器项目规则
```

建议从 [课程指南](docs/course-guide.md) 开始，再阅读 [系统架构](docs/architecture.md) 和 [模板结构审查](docs/architecture-review.md)。开始功能开发前先阅读 [Spec 编写规范](specs/README.md)；涉及 HTTP 时同时阅读 [Contract 编写规范](contracts/README.md)。

## 环境变量

默认值足以完成本地开发。需要覆盖时，将 `.env.example` 复制为 `.env` 并在启动命令所在的终端加载它：

```bash
set -a && source .env && set +a
npm run dev
```

生产环境务必设置 `COOKIE_SIGN_KEY`（会话 cookie 签名密钥，32+ 随机字符；默认值仅用于本地演示）与 `AUTH_RATE_LIMIT`（登录限流阈值，默认 30 次/分钟），详见 `.env.example`。

不要提交 `.env`、数据库文件或密钥。
