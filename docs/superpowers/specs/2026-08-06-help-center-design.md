# 帮助中心（/help 多页面）（设计稿）

> 日期：2026-08-06　项目：Project_A 足球赛事平台
> 状态：已确认（用户指定：多页面形态 + 不用 OD 设计，手写实现）

## 1. 目标

提供帮助中心页面：平台介绍、核心功能介绍、MCP 服务器接入配置方法，帮助用户与 AI 客户端（opencode/WorkBuddy）快速上手。

## 2. 页面结构（Next.js App Router，纯 SSR 静态内容）

### /help（总览）

- 平台简介（一句话 + 段落）
- 用户角色说明：游客 / 注册用户 / 管理员（各自能力）
- 三大入口卡片：功能介绍 → /help/features；MCP 接入 → /help/mcp；快速上手（演示账号 alice/alice12345、默认后端 :7001）
- 核心入口链接（赛程/球队/积分榜/对阵图）

### /help/features（功能介绍）

区块列表（图标 + 标题 + 描述）：

- 赛程浏览：多维度筛选（赛事/球队/状态/阶段）+ 分页
- 球队体系：球队详情/球员名单/近期战绩
- 积分榜与对阵图：自动计算排名与晋级路径
- 比分预测：开赛前提交、开赛锁定、完赛命中比对
- 评论互动：公开浏览、登录发布、本人/管理员删除
- 收藏与个人中心：收藏比赛/球队、预测与收藏集中管理

### /help/mcp（MCP 接入）

- 什么是 MCP：一句话 + 本项目 MCP 能力说明
- 前置条件：Node >= 24；后端已启动（/api/health）
- 凭据配置：环境变量 MCP_USERNAME/MCP_PASSWORD（示例 alice/alice12345 仅演示）；.env.example 说明
- opencode 配置：JSON 代码块（可复制）+ 示例文件 docs/agent/opencode.football.example.json
- WorkBuddy / 其他客户端：命令 + 工作目录 + 环境变量
- 17 工具清单表（名称/接口/鉴权/参数摘要）
- 自然语言调用示例（3-4 条）
- 错误码说明（业务码表 + MCP_* 码表）
- 安全边界（零凭据字面量、重试上限、requestId 定位、不泄露堆栈）

## 3. 技术要点

- 三个页面均为 Server Component（静态内容 SSR）；页面间用 Link 互跳
- Header 导航加"帮助"入口
- MCP 配置页代码块：`<CopyButton>` client 组件（navigator.clipboard + 成功反馈），纯增强
- 内容来源：`docs/agent/009-mcp.md`（MCP 部分保持一致，工具清单/错误码同源）
- 设计系统：足球绿 #1B8C3E、卡片（rounded-2xl + accent 条）、slate 明暗、暗色适配、响应式无横向溢出
- 无新增依赖（不引文档渲染框架）

## 4. 测试

- 组件测试：三页面渲染关键内容（标题/区块/工具清单数量 17）+ CopyButton（复制成功反馈）
- E2E：1 条路径（Header 帮助入口 → /help → /help/features → /help/mcp 关键内容可见）

## 5. 边界（不做）

- 不做搜索/站内文档系统/版本化
- 不做登录态个性化
- 不引 markdown 渲染库（手写 Tailwind 区块）
