# 镜像产物包（Release Package）

本包用于离线部署：无需自行构建即可运行完整服务，可离线操作（不依赖网络）。

## 包含内容

| 文件                  | 说明                                                        |
| --------------------- | ----------------------------------------------------------- |
| `worldcup-images.tar` | linux/amd64 双容器镜像（infra-backend + infra-frontend）    |
| `course-demo.sqlite`  | 演示数据库（48 队世界杯真实赛果 + 演示账号 + 真实开球时间） |
| 本文件                | 加载与启动说明                                              |

环境要求：Docker（含 Compose v2+）。

## 下载位置

- GitHub Release：https://github.com/szc12888/football-web/releases/tag/v1.0.2
  - `worldcup-images.tar`：linux/amd64 双容器镜像
  - `course-demo.sqlite`：演示数据库（干净初始数据）
  - `web-demo.mp4`：浏览器核心功能演示视频（见 v1.0.1 Release 资产）
  - `mcp-demo.mp4`：Agent（MCP）调用演示视频（见 v1.0.1 Release 资产）
- 网盘镜像（备用）：https://pan.baidu.com/s/1JO8TBObkTz_aNre2A8_RNQ（提取码 ic83）

## 一、加载镜像（一次性）

```bash
docker load -i worldcup-images.tar
```

## 二、启动（一条命令）

将 `infra/compose.yaml` 与 Dockerfile 放在与本包同级的项目根目录后：

```bash
docker compose -f infra/compose.yaml up -d
```

若项目目录不在本地，可手动运行容器（需按镜像内设置的 HOSTNAME/端口）：

```bash
# backend
docker run -d --name football-backend -v course-data:/app/backend/data \
  -e HOSTNAME=0.0.0.0 -e COOKIE_SECURE=false -e BACKEND_PORT=7001 \
  -p 7001:7001 infra-backend:latest

# frontend
docker run -d --name football-frontend -p 3000:3000 \
  -e HOSTNAME=0.0.0.0 -e BACKEND_INTERNAL_URL=http://host.docker.internal:7001 \
  infra-frontend:latest
```

推荐方式：使用仓库内 `infra/compose.yaml`（后端不暴露宿主端口，经前端同源代理）。

## 三、数据库挂载说明

- 将 `course-demo.sqlite` 放入 backend 容器的 `/app/backend/data/` 目录（Docker 部署时挂载命名卷 `course-data` 到该目录；首次启动若目录为空，镜像会按内置演示数据自动建库，可直接使用）
- 查看卷位置：`docker volume inspect course-data`

## 四、访问地址与演示账号

- Web 页面：http://localhost:3000
- 健康检查：http://localhost:3000/api/health
- 管理员：`admin` / `admin12345`
- 普通用户：`alice` / `alice12345`

## 五、产物生成（复现打包）

```bash
docker save infra-backend:latest infra-frontend:latest -o worldcup-images.tar
```

演示数据库由后端启动时自动生成（seed 内置在镜像中），`course-demo.sqlite` 为已含数据的一次性导出副本。
