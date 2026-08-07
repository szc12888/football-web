足球赛事信息服务平台（Web 全栈开发课程项目）
================================================

项目功能（详见仓库根目录 README.md）：

   - 赛事浏览（游客免登录）：赛程与比赛详情、积分榜（三级排序 + 并列排名）、
     淘汰赛对阵图（点球决胜高亮）、球队与球员档案、48 队世界杯真实赛果演示数据
   - 用户能力（注册登录）：收藏比赛/球队、赛果比分预测（开赛后锁定、命中统计）、
     评论互动、个人中心（头像上传、资料修改、竞猜数据）
   - 管理员能力：比赛结果录入（单向状态机 + 操作留痕）、球队/球员/赛事管理、
     文件批量导入、每场首发维护
   - 工程化：Spec → OpenAPI 契约 → 实现 → 测试全链路追溯、自动化测试
     （后端 HTTP 契约测试 + 前端组件测试 + E2E）、Docker Compose 容器化部署、
     MCP 工具接入（Agent 可调用，接入文档见 docs/agent/009-mcp.md）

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
   - MCP 帮助页：http://localhost:3000/help/mcp（工具表与调用示例）

5. 演示账号

   - 管理员：admin / admin12345
   - 普通用户：alice / alice12345
   （均内置在演示数据中，可用作角色权限演示与验证）

6. 课程印象（可选）

   本课程最有价值之处是"Spec → Contract → 实现 → 测试"的完整闭环，
   让我体会到可追溯验收与契约先行对多端协作的约束力。
   建议：后续可补充部署到公网的实际链路演示，让评审端直接体验。

7. 交付物索引（详见仓库根目录 README.md「课程交付材料」）

   - 处理报告：
     - 性能问题排查报告：docs/reports/performance-analysis.md
       （发现 → 定位 → 解决 → 同条件验证）
     - 竞态资源分析报告：docs/reports/race-condition-analysis.md
       （场景 → 风险 → 机制 → 并发测试）
   - 功能演示录屏（浏览器核心路径 + Agent 调用）：
     [待补充——视频文件或免权限可访问链接将在验收前填入]
   - x64 镜像产物包（linux/amd64 双容器 + 演示数据库 + 资源文件）：
     - 本机路径：deliverable/football-deliverable.tar（含 worldcup-images.tar、
       course-demo.sqlite、INSTALL.txt；docker load + 启动说明见包内文件）
     - 网盘下载链接：[待补充——验收前填入]
