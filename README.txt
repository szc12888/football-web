Football Hub 足球赛事信息服务平台 - 使用说明
============================================

1. GitHub 仓库地址

   https://github.com/szc12888/football-web.git
   分支：main（交付）与 dev（活跃开发）。

2. 启动命令（一条命令起服务）

   方式 A（本地开发，需 Node.js 24+）：
     npm install
     npm run dev
     访问 http://localhost:3000

   方式 B（Docker 部署，推荐）：
     docker compose -f infra/compose.yaml up -d
     访问 http://localhost:3000

   方式 C（离线部署，无需网络与构建）：
     从 GitHub Release 下载镜像产物包与演示视频：
       https://github.com/szc12888/football-web/releases/tag/v1.0.1
     （worldcup-images.tar、course-demo.sqlite、web-demo.mp4、mcp-demo.mp4；
       网盘备用：https://pan.baidu.com/s/1JO8TBObkTz_aNre2A8_RNQ 提取码 ic83）
     详见 docs/release-package.md，加载与启动：
       docker load -i worldcup-images.tar
       docker compose -f infra/compose.yaml up -d

3. 数据库和资源文件挂载说明

   - Docker 部署时 SQLite 数据由命名卷 course-data 持久化，
     挂载于容器内 /app/backend/data；down 不删数据，down -v 才清空
   - 查看卷位置：docker volume inspect course-data
   - 镜像内置演示数据（2026 世界杯 48 队真实赛果、演示账号、
     球队球员大名单、真实开球时间），首次启动自动建库，开箱即用
   - 离线部署：将 course-demo.sqlite 放入后端容器 /app/backend/data/
     即可直接使用既有数据

4. 访问地址与演示账号

   本地访问：http://localhost:3000
   健康检查：http://localhost:3000/api/health
   演示账号：管理员 admin / admin12345；普通用户 alice / alice12345
   （暂无公网部署，如需可另提供公网地址）
