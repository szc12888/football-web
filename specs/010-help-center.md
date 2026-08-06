# 010：帮助中心

> 状态：设计已批准，待实现
> 关联事项：Project_A 交付完善（介绍/功能/MCP 接入文档页）；内容与 `docs/agent/009-mcp.md` 同源。

## 目标

提供帮助中心多页面：平台介绍、核心功能介绍、MCP 服务器接入配置方法，帮助用户与 AI 客户端快速上手。

## 用户故事

作为访问者或 AI 客户端使用者，我希望通过帮助页面了解平台功能并学会配置 MCP 服务器，以便快速开始浏览和调用。

## 范围

- `/help` 总览页（平台简介 + 角色说明 + 三大入口卡片 + 核心入口链接 + 演示账号提示）
- `/help/features` 功能介绍页（核心功能区块）
- `/help/mcp` MCP 接入页（前置条件/凭据配置/opencode 与 WorkBuddy 配置/17 工具清单/调用示例/错误码/安全边界 + 可复制代码块）
- Header 导航"帮助"入口
- `CopyButton` client 组件（代码块复制）
- 组件测试 + E2E 1 条路径

## 非目标

- 搜索/站内文档系统/版本化
- 登录态个性化
- 引入 markdown 渲染库

## 业务规则

- BR-01：三个页面均为 Server Component（静态内容，无动态数据）。
- BR-02：MCP 配置内容（工具清单 17 个、错误码、凭据示例）与 `docs/agent/009-mcp.md` 一致，不得漂移。
- BR-03：零凭据字面量——页面展示的凭据示例仅限演示账号（alice/alice12345）且标注"仅演示环境"，不出现其他真实凭据。
- BR-04：CopyButton 仅增强复制体验，不影响内容可读性（代码块本身完整展示）。
- BR-05：设计遵循设计系统（emerald-600 #1B8C3E、卡片 accent 条、slate 明暗、暗色适配、移动端无横向溢出）。

## Contract 影响

- 结论：无（纯前端页面，无 HTTP 契约变更）。
- 理由：仅新增静态展示页与导航入口，不改变任何请求/响应。
- OpenAPI operation：无。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：访问 `/help` 渲染平台简介、角色说明、入口卡片（链接到 /help/features 与 /help/mcp）、演示账号提示。
- **AC-02**：访问 `/help/features` 渲染全部核心功能区块（赛程/球队/积分榜对阵图/预测/评论/收藏）。
- **AC-03**：访问 `/help/mcp` 渲染：前置条件、凭据配置（含 .env.example 说明）、opencode 配置 JSON、WorkBuddy 配置、**恰好 17 个工具的清单表**、自然语言调用示例、错误码说明（含 MCP_* 码）、安全边界。
- **AC-04**：Header 导航含"帮助"入口，链接 `/help`；三个页面间 Link 互跳正常。
- **AC-05**：CopyButton 点击复制代码块内容并显示成功反馈（"已复制"），随后恢复。
- **AC-06**：三页面暗色模式正常、移动端无横向溢出。

## 验证映射

| AC        | 验证方式       | 命令或可复现步骤                                                   | 结果 / 证据 |
| --------- | -------------- | ------------------------------------------------------------------ | ----------- |
| AC-01..03 | 组件测试       | `npm run test --workspace frontend`（help-pages.test.tsx，6 用例） | 通过        |
| AC-04/05  | 组件测试 + E2E | 同上 + `npx playwright test`（help-flow 1 条路径）                 | 通过        |
| AC-06     | 人工验收       | 浏览器暗色/移动视口检查                                            | 待执行      |
| 全量      | npm run check  | lint + format + test + build                                       | 待执行      |

## 验收记录

- 实现计划：设计稿 `docs/superpowers/specs/2026-08-06-help-center-design.md`（用户确认：多页面 + 手写实现，不用 OD）。提交：`db13086`（design+spec）、`9fa4562`（实现 + 测试 + E2E）。
- 组件测试：`help-pages.test.tsx` 6/6（/help 总览角色与入口卡片、/help/features 六个功能区块、/help/mcp 前置条件/凭据/客户端配置/17 工具表/示例/错误码/安全边界、CopyButton 复制反馈）。全量前端 138 通过。
- E2E：15/15（新增 help-flow：Header 帮助入口 → /help → /help/features → /help/mcp 全链路；auth-flow 登录/登出断言从 URL 改为 Header 状态——Next dev 模式 router.push 偶发丢失导致 URL 断言间歇失败，Header 状态是 session 生效的直接信号，repeat=5 验证稳定）。
- 人工验收：待执行（暗色模式、移动端无横向溢出、链接跳转）。
- 已知限制：MCP 配置页代码块为手写展示（无语法高亮库）；CopyButton 依赖 navigator.clipboard（非 HTTPS 环境可能不可用，按钮自动降级为无反馈）。
