# 021 容器化部署（Docker Compose 双容器）

- 状态：ready
- 日期：2026-08-07
- 前置：018 赛事级球员模型（含球员档案与关联行）、020 用户主页（含头像上传 `/uploads` 静态服务）
- 关联课程要求：Project_A「容器化与部署（必做）」：Dockerfile + docker-compose.yml（端口映射、环境变量、命名数据卷、健康检查）、linux/amd64、.env.example 说明、生产关闭调试信息、演示数据开箱即用

## 背景

仓库已有 `infra/backend.Dockerfile`、`infra/frontend.Dockerfile`、`infra/compose.yaml` 初稿（此前手工搭起），但存在四类缺陷，未达到课程验收标准：

1. **前端未使用 standalone 产物**：`next.config.ts` 已配置 `output: "standalone"`，但 Dockerfile 仍 `npm run start`（`next start`）带全量 devDependencies 跑，镜像大且启动慢。
2. **`BACKEND_INTERNAL_URL` 注入位置错误**：compose 把 `BACKEND_INTERNAL_URL` 作为**运行时 environment** 传给 frontend，但 Next.js rewrites 的 destination 在**构建时**求值——运行时环境变量不生效，容器内前端会回退默认 `http://localhost:7001` 直连失败。必须走 `build.args`。
3. **`/uploads` 未代理**：020 头像静态服务由后端 `GET /uploads/:name` 提供，前端同源代理缺 `/uploads` 规则，容器部署下头像 404。
4. **缺 `.dockerignore`**：`COPY backend backend` 会把运行时 SQLite（`backend/data/`）与 node_modules 打进构建上下文/镜像，镜像臃肿且数据泄漏进构建产物。

## 交付物

| 文件                        | 说明                                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.dockerignore`             | 根级：排除 node_modules/.git/backend/data/frontend/.next/docs/scripts/specs/plans 等                                                                           |
| `infra/backend.Dockerfile`  | node:24-alpine 多阶段：build 阶段 `npm ci` + `mwtsc` 编译；runtime 阶段 `npm ci --omit=dev` + 拷贝 dist/bootstrap.js/package.json；non-root `node` 用户        |
| `infra/frontend.Dockerfile` | node:24-alpine 多阶段：build 阶段 `ARG BACKEND_INTERNAL_URL` + `next build`；runtime 阶段拷 `.next/standalone/frontend` + `.next/static`；non-root `node` 用户 |
| `infra/compose.yaml`        | 修正 frontend 注入（build.args）；frontend 增加健康检查；保留命名卷 course-data 与 backend 健康检查                                                            |
| `frontend/next.config.ts`   | rewrites 增加 `/uploads/:path*` → 后端                                                                                                                         |
| `.env.example`              | 补容器化环境变量与使用说明（含 MCP 凭据仅客户端侧、生产注入方式）                                                                                              |
| `README.md`                 | 容器化章节：一条命令构建启动、访问地址、演示账号、数据卷挂载说明                                                                                               |

## 验收标准（AC）

- AC-01：`docker compose -f infra/compose.yaml build` 在 `linux/amd64` 下成功（本机 Windows 无法验证产物平台，以多阶段 + node:24-alpine 基础镜像 + 无平台相关依赖保证；本机 `docker compose build` 成功即视为通过）。
- AC-02：`docker compose -f infra/compose.yaml up -d` 后，backend 健康检查通过、frontend 健康检查通过；`docker compose ps` 两服务均 healthy。
- AC-03：宿主机 `http://localhost:3000/api/health` 返回 200 且 `{ status: "ok", service: "football-api", timestamp }`（经前端同源代理到容器内后端），证明 rewrites 在容器内正确工作。
- AC-04：首页 `http://localhost:3000/` 返回 200 且包含赛事列表内容（演示数据开箱即用）。
- AC-05：登录后上传头像，`http://localhost:3000/uploads/<file>` 可访问（/uploads 代理生效）。
- AC-06：重启容器（`docker compose restart` 或 down/up）后收藏/预测/用户数据仍存在（命名卷 course-data 持久化 SQLite）。
- AC-07：`docker exec <backend容器> id` 显示 non-root 用户（node）；镜像内无 `backend/data/*.sqlite` 构建残留。
- AC-08：`.env.example` 与 README 标注了环境变量用途、演示账号、数据卷挂载路径与访问地址。

## 范围外

- 不引入反向代理（nginx）；容器直连 3000/7001。
- 不实施 GitHub Actions 镜像构建/推送（课程未要求）。
- 不修改后端代码与契约；`/uploads` 代理为前端基础设施变更，后端 HTTP 行为不变。
