# 003b 用户身份前端 — 设计稿

> 范围：前端 UI 块（登录/注册/个人中心 + 全局导航栏）
> 关联：003 后端已完成（9 个 auth 端点）；004 后端已完成；002 前端浏览已完成
> 实现时使用 Open Design 辅助 UI 设计

## 一、关键决策（brainstorming 共识）

1. **范围**：全局 header（登录态）+ 登录页 `/login` + 注册页 `/register` + 个人中心 `/me`（改昵称 + 改密码）
2. **Auth 状态**：Client Component header + React Context。`UserProvider` 挂载时 `GET /api/auth/me`，结果存 Context；登录/登出/改资料后 `refetch` 刷新
3. **鉴权**：httpOnly cookie 自动携带，前端无需处理 token；个人中心页未登录重定向 `/login`
4. **UI 实现**：使用 Open Design 辅助设计各页面 UI 风格

## 二、架构与组件树

```
layout.tsx
└── UserProvider (Client, Context)
    ├── Header (Client)              ← 读 context, 显示 登录/注册 或 昵称+下拉
    ├── /login/page.tsx (Client)     ← 登录表单
    ├── /register/page.tsx (Client)  ← 注册表单
    └── /me/page.tsx (Client)        ← 改昵称 + 改密码
```

**数据流**：

- `UserProvider` 挂载时 `GET /api/auth/me`，结果存 Context（`{ user, loading, refetch }`）
- `Header` 读 Context：未登录→"登录/注册"链接，已登录→昵称+下拉（个人中心/登出）
- 登录/注册成功 → `refetch()` 刷新 header
- 登出 → `POST /api/auth/logout` → `refetch()` → 状态清空
- 改昵称/改密码 → `PATCH /api/me/*` → 刷新 Context user

**新增文件**：

- `src/lib/auth-context.ts`（`UserContext`、`UserProvider`、`useUser` hook）
- `src/components/Header.tsx`（全局导航栏）
- `src/components/UserMenu.tsx`（已登录状态下拉菜单：个人中心/登出）
- `src/app/login/page.tsx`（登录页）
- `src/app/register/page.tsx`（注册页）
- `src/app/me/page.tsx`（个人中心，需登录）
- `src/lib/types.ts` 追加 `UserProfile` 类型

**与 002 衔接**：不改 `layout.tsx` 结构，Header 作为 `UserProvider` 的子组件插入 body 顶部。

## 三、页面 UI

### Header

- 左侧：赛事平台名称（链接首页）
- 右侧：加载中→骨架；未登录→"登录"/"注册"按钮；已登录→昵称 + 下拉菜单
- 响应式：移动端堆叠，logo 缩小

### 登录页 `/login`

- 居中 Card，表单：username + password + 提交按钮
- 底部链接"没有账号？注册"→ `/register`
- 四态：加载中（按钮禁用+spinner）、成功（跳转首页）、错误（红色提示含 message）、空不适用

### 注册页 `/register`

- 居中 Card，表单：username + password + nickname（可选）+ 提交按钮
- 底部链接"已有账号？登录"→ `/login`
- 四态：同上；409 `USERNAME_TAKEN` 特殊提示

### 个人中心 `/me`

- 需登录（未登录→重定向 `/login`）
- 两个 Card 区域：
  - 改昵称：当前昵称显示 + 新昵称输入 + 提交
  - 改密码：旧密码 + 新密码 + 确认新密码 + 提交
- 四态：加载中、成功（绿色提示）、错误（红色提示含 code/message）、空不适用

## 四、错误处理

- 每个表单覆盖四态（加载/成功/错误/空）
- 网络错误 vs 业务错误：`ApiError` 区分 status+code
  - `INVALID_CREDENTIALS` → "用户名或密码错误"
  - `USERNAME_TAKEN` → "用户名已被占用"
  - `PASSWORD_TOO_WEAK` → "密码至少 8 位"
  - `UNAUTHORIZED` → 重定向登录页
  - 其他 → 显示 message + requestId
- Header 的 `/api/auth/me` 401 静默（未登录是正常态）

## 五、测试策略

- 组件测试（vitest + React Testing Library）：
  - `Header.test.tsx`：未登录态（显示登录/注册链接）、已登录态（显示昵称+下拉）
  - `LoginPage.test.tsx`：表单提交成功/失败、跳转
  - `RegisterPage.test.tsx`：注册成功、409 冲突、校验失败
  - `MePage.test.tsx`：改昵称成功、改密码成功、旧密码错误、未登录重定向
- Mock 策略：与 002 一致，`vi.mock("@/lib/api.client")` + `vi.mock("next/navigation")`
- E2E：登录→个人中心→改昵称→登出，1 条核心路径

## 六、契约对接

003 后端已就绪，端点：

| 端点                 | 方法  | 用途     |
| -------------------- | ----- | -------- |
| `/api/auth/register` | POST  | 注册     |
| `/api/auth/login`    | POST  | 登录     |
| `/api/auth/logout`   | POST  | 登出     |
| `/api/auth/me`       | GET   | 当前用户 |
| `/api/me/password`   | PATCH | 改密码   |
| `/api/me/profile`    | PATCH | 改昵称   |

`UserProfile` 类型：`{ id, username, role, nickname, isActive, createdAt, updatedAt }`

## 七、安全

- 密码不存 localStorage，不暴露 URL
- 前端校验仅体验优化，后端校验为权威
- 登出即清 Context + 重定向首页
- 所有写操作 fetch 自动带 cookie（httpOnly）

## 八、003b 不做的事

- 邮箱字段、邮箱激活、OAuth、2FA — 明确不做
- 收藏/预测/评论页面 — 006/007/008
- 管理员页面 — 004b 同批
- 密码强度验证（前端）— 仅长度提示，复杂度由后端校验

## 九、实现计划预估

单轮约 10–12 个任务：

- 类型 + Context：`UserProfile` 类型 + `UserProvider` + `useUser` hook（1–2）
- Header 组件：`Header` + `UserMenu`（1–2）
- 登录页：`/login` 表单（1–2）
- 注册页：`/register` 表单（1–2）
- 个人中心：`/me` 改昵称 + 改密码（1–2）
- 测试：组件测试 × 4 文件（2）
- E2E：核心路径 1 条（1）
- 文档：spec + AGENTS.md handoff（1）
