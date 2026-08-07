足球赛事信息服务平台（Web 全栈开发课程项目）
================================================

1. GitHub 仓库地址

   https://github.com/szc12888/football-web.git

   若为私有仓库，请邀请评审账号 sunshinezxf@hotmail.com。

2. 一条命令启动（Docker Compose，构建 + 启动双容器）

   docker compose -f infra/compose.yaml up -d --build

   环境要求：Docker Desktop（含 Compose v2+），容器镜像 linux/amd64，
   Windows/macOS/Linux 均可直接构建运行。

3. 数据库与资源文件挂载说明

   - 命名数据卷：course-data（由 infra/compose.yaml 声明，仅 backend 容器挂载）
   - 挂载点：容器内 /app/backend/data（SQLite 数据库与上传文件所在目录）
   - 宿主位置：docker volume inspect course-data 查看；数据保留于命名卷，
     容器重建/停止不丢失（down -v 才会清空）
   - 演示数据：镜像内置 48 队世界杯赛果、球队球员大名单与演示用户，
     首次启动自动建库灌数据，开箱即用

4. Web 服务访问地址

   - Web 页面：http://localhost:3000（本地访问）
   - 后端经前端同源代理（/api、/uploads），无需直接暴露端口：
     健康检查 http://localhost:3000/api/health
   - API 契约文档：contracts/openapi.yaml（仓库内）

5. 演示账号

   - 管理员：admin / admin12345
   - 普通用户：alice / alice12345
   （均内置在演示数据中，可用作角色权限演示与验证）

6. 课程印象（可选）

   本课程最有价值之处是"Spec → Contract → 实现 → 测试"的完整闭环，
   让我体会到可追溯验收与契约先行对多端协作的约束力。
   建议：后续可补充部署到公网的实际链路演示，让评审端直接体验。
