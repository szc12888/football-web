# 003 用户身份后端 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 002 既有的 Midway.js + SQLite 后端之上叠加身份底座：users/sessions 表、httpOnly cookie session 鉴权、register/login/logout/me、个人中心改密码改昵称、管理员用户管理 + 密码重置 + seed 演示账号，新增 9 个端点与配套 OpenAPI 契约，不动 002 任何代码。

**Architecture:** 沿用 002 四层架构（Controller / Service / Entity / Middleware）+ IoC/DI。新增 `AuthMiddleware` 注册在 002 `RequestContextMiddleware` 之后，仅注入 `ctx.user` 不抛错；授权在各 Controller 用 helper 显式检查。session 用 SQLite `sessions` 表（与 users 同库），密码用 `crypto.scryptSync`（零 native 依赖）。所有错误走 002 `AppError` + envelope 中间件，复用 `{ data }` / `{ error: { code, message, requestId } }` 响应结构。

**Tech Stack:** Midway.js 4 + `@midwayjs/koa`、`node:sqlite` `DatabaseSync`、`node:crypto` scrypt、TypeScript 5.9、`node --test`。后端 `test` 脚本 `npm run build && node --test test/*.test.mts` 自动覆盖新测试。

## Global Constraints

- 仓库根运行检查：`npm run check`；后端单独：`npm run lint --workspace backend`、`npm run test --workspace backend`。
- TypeScript 全程；两空格缩进；提交前 `npm run format` 且 `format:check` 全绿。
- 状态码：200 查询/更新、201 创建、204 删除、400 参数错误、401 未登录、403 无权限、404 不存在、409 用户名冲突、500 内部错误；统一错误结构含 `code`/`message`/`requestId`。
- 接口前缀 `/api/*`；02 既有 5 个公开端点（tournaments/teams/matches）保持公开，003 不动。
- `password_hash` 永不外泄：所有 `UserProfile` / `AdminUserView` 序列化都 strip 该字段；日志不记 `password` / `password_hash`。
- cookie：`httpOnly` + `sameSite=lax` + `path=/`；生产 `secure=true` 由 `NODE_ENV=production` 控制。
- seed 幂等：users + sessions 表均空时插入 4 个用户（admin/alice/bob/carol），与 002 seed 互不依赖。
- 本地不入库（Windows 适配，勿提交/推送）：`frontend/package.json` 的 `dev: node dev.js`、未跟踪 `frontend/dev.js`、根 `package.json`/`package-lock.json` 的 `cross-env`。每次 `git add` 仅暂存本任务的目标文件。
- 002 后端测试用 **spawn 真实后端（`node bootstrap.js`）+ fetch** 的 HTTP 契约测试；003 沿用同一模式。
- `AGENTS.md` 提交前自检：`npm run format` → `npm run check` → 选择性 `git add` → Conventional Commits `type(scope): subject`。

---

## File Structure

- Create: `backend/src/utils/password.ts` — scrypt 哈希/验证 + session id 生成
- Modify: `backend/src/utils/http-error.ts` — 新增 7 个错误码 + 3 个 helper
- Create: `backend/src/entity/user.service.ts` — users 表 CRUD
- Create: `backend/src/entity/session.service.ts` — sessions 表 CRUD + 过期清理
- Create: `backend/src/service/auth.service.ts` — register/login/logout/changePassword 业务编排
- Create: `backend/src/service/user.service.ts` — 管理员用户管理 + 个人中心业务编排
- Create: `backend/src/middleware/auth.middleware.ts` — 读 cookie → 查 session → 注入 ctx.user
- Create: `backend/src/utils/auth-context.ts` — `requireUser`/`requireRole`/`getUser` helper + ctx 类型扩展
- Create: `backend/src/controller/auth.controller.ts` — register/login/logout/me
- Create: `backend/src/controller/me.controller.ts` — 改密码/改昵称
- Create: `backend/src/controller/admin.user.controller.ts` — 管理员用户管理
- Modify: `backend/src/configuration.ts` — 注册 AuthMiddleware 在 RequestContextMiddleware 之后
- Modify: `backend/src/config/config.default.ts` — 新增 `auth` 配置块
- Modify: `backend/src/interface.ts` — 新增 User/Session/UserProfile/AdminUserView 类型 + Role
- Modify: `backend/src/entity/database.service.ts` — CREATE TABLE users + sessions；seed users
- Create: `backend/test/password.util.test.mts` — 密码工具纯函数单测
- Create: `backend/test/auth.api.test.mts` — auth API 契约测试（AC-A1..A10）
- Create: `backend/test/admin.user.api.test.mts` — 管理员 API 契约测试（AC-Ad1..7）
- Modify: `backend/test/seed.idempotent.test.mts`（若存在；否则新建 `seed.users.test.mts`）— users seed 幂等
- Modify: `contracts/openapi.yaml` — 9 个新端点 + schemas + cookieAuth securityScheme
- Create: `specs/003-user-identity.md` — 正式 spec 文档（含 AC + 验证映射）

## Interfaces（跨任务约定）

- `hashPassword(plain: string): string` → `"scrypt$<saltBase64>$<hashBase64>"`
- `verifyPassword(plain: string, stored: string): boolean`
- `generateSessionId(): string` → 43 字符 base64url
- `UserService`（entity 层）：
  - `findById(id: number): User | null`
  - `findByUsername(username: string): User | null`
  - `listWithFilters({ page, pageSize, role?, isActive? }): { data: AdminUserView[]; pagination: {...} }`
  - `create({ username, passwordHash, role, nickname }): User`
  - `updatePassword(id, passwordHash): void`
  - `updateProfile(id, { nickname? }): User`
  - `updateRole(id, role): void`
  - `setActive(id, isActive): void`
- `SessionService`（entity 层）：
  - `create({ userId, expiresAt, ip?, userAgent? }): string`（返回 sid）
  - `findUserBySid(sid): { user: User; session: Session } | null`
  - `deleteBySid(sid): void`
  - `deleteByUserId(userId): void`
  - `deleteExpired(): number`
- `AuthService`（service 层）：
  - `register(username, password, nickname?): { user: UserProfile; sid: string; maxAge: number }`
  - `login(username, password): { user: UserProfile; sid: string; maxAge: number }`
  - `logout(sid): void`
  - `changePassword(userId, oldPassword, newPassword): UserProfile`
- `UserService`（service 层，命名 `UserBizService` 避免与 entity 重名）：
  - `listUsers({ page, pageSize, role?, isActive? }): { data: AdminUserView[]; pagination }`
  - `getUser(id): AdminUserView`
  - `updateProfile(userId, { nickname? }): UserProfile`
  - `adminUpdateUser(targetId, { role?, isActive?, nickname? }, operatorId): AdminUserView`
  - `adminResetPassword(targetId, newPassword, operatorId): UserProfile`
- `AuthContext` helper：
  - `getUser(ctx): User | null`
  - `requireUser(ctx): User`（抛 401 UNAUTHORIZED if null）
  - `requireRole(ctx, role): User`（先 requireUser，再查 role，否则 403 FORBIDDEN）
- 类型：`User = { id; username; passwordHash; role; nickname; isActive; createdAt; updatedAt }`、`Session = { sid; userId; createdAt; expiresAt; ip?; userAgent? }`、`UserProfile = { id; username; role; nickname; isActive; createdAt; updatedAt }`、`AdminUserView = UserProfile`（同 shape；admin 视图也 strip passwordHash）、`Role = 'user' | 'admin'`。

---

### Task 1: 依赖检查与正式 spec 文档

**Files:**

- Create: `specs/003-user-identity.md`

**Interfaces:**

- Produces: 003 正式 spec，含 AC-01..18 + 验证映射表（证据列待实现后填）。

- [ ] **Step 1: 写 `specs/003-user-identity.md`**

按 `specs/_template.md` 结构，把 `docs/superpowers/specs/2026-07-23-003-user-identity-design.md` 改写为正式 spec（去 design-only 的"实现计划预估"等段，加 AC + 验证映射表）。AC 编号 AC-01..18 对应 design 的 BR-A1..A6（→AC-01..06）、BR-M1..M3（→AC-07..09）、BR-Ad1..6（→AC-10..15）、seed 幂等（AC-16）、密码工具单测（AC-17）、契约 securitySchemes（AC-18）。

```markdown
# 003：用户身份

> 状态：实现中（设计稿 `docs/superpowers/specs/2026-07-23-003-user-identity-design.md` 已落地；后端待实现）
> 关联事项：Project_A 第二块；004/006/007/008 所有写操作依赖本 spec 的鉴权中间件。

## 目标

学习者可以注册账号、登录获得会话、登出销毁会话；登录后可查看自己的资料、修改昵称与密码；管理员可列出所有用户、改 role/active/昵称、重置密码。游客继续可读 002 公开端点。

## 用户故事

作为球迷，我希望拥有账号以便后续使用收藏、预测、评论等个人功能；作为管理员，我希望管理用户账号以便控制谁能登录与执行写操作。

## 范围

- 后端 users + sessions 表（与 002 同 SQLite 库）
- `AuthMiddleware`：httpOnly cookie 鉴权，注入 `ctx.user`
- 公开 API：`POST /api/auth/register`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`
- 个人中心：`PATCH /api/me/password`、`PATCH /api/me/profile`
- 管理员：`GET /api/admin/users`、`GET /api/admin/users/{id}`、`PATCH /api/admin/users/{id}`、`POST /api/admin/users/{id}/password`
- seed：1 admin + 3 user（admin/admin12345、alice/alice12345、bob/bob12345、carol/carol12345）
- OpenAPI 契约：9 个新端点 + cookieAuth securityScheme

## 非目标

- 前端 UI（登录/注册/个人中心页）— 留待后续前端块
- 邮箱字段、邮箱激活、邮箱密码重置 — 完全不做
- OAuth、2FA、token 刷新、session 滑动续期 — 不做
- 独立 audit log 表 — 用 `users.updated_at` + 业务日志
- CSRF Origin 检查、登录限流 — 标 follow-up

## 业务规则

- BR-A1：username 3-32 字符、正则 `^[a-zA-Z0-9_]+$`、唯一；格式/长度违反 400 `INVALID_QUERY`；用户名冲突 409 `USERNAME_TAKEN`
- BR-A2：password 8-128 字符；长度不足 400 `PASSWORD_TOO_WEAK`
- BR-A3：登录用户不存在/密码错 401 `INVALID_CREDENTIALS`（不泄露用户是否存在）
- BR-A4：register/login 成功后自动签发 session
- BR-A5：logout 幂等，sid 不存在也返回 204
- BR-A6：封禁用户登录 403 `USER_INACTIVE`；已登录被停用后下次请求 `ctx.user=null`，需鉴权接口 401
- BR-M1：未登录调需鉴权接口 401 `UNAUTHORIZED`
- BR-M2：`oldPassword` 不匹配 401 `INVALID_CREDENTIALS`
- BR-M3：改密码不撤销其他 session
- BR-Ad1：非 admin 调管理员接口 403 `FORBIDDEN`
- BR-Ad2：目标用户不存在 404 `USER_NOT_FOUND`
- BR-Ad3：管理员不能改自己 role/isActive（防锁死/自封禁）；改自己 nickname 允许
- BR-Ad4：重置密码不撤销该用户 session
- BR-Ad5：停用用户后该用户所有现存 session 立即失效
- BR-Ad6：操作留痕仅用 `users.updated_at`，不建独立 audit 表

## Contract 影响

- 结论：新增。
- 理由或影响摘要：003 引入鉴权端点与 cookieAuth 安全方案；002 公开端点保持公开，不受影响。
- OpenAPI operation：`POST /api/auth/register`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`PATCH /api/me/password`、`PATCH /api/me/profile`、`GET /api/admin/users`、`GET /api/admin/users/{id}`、`PATCH /api/admin/users/{id}`、`POST /api/admin/users/{id}/password`
- 迁移 / 废弃安排：不适用（全新端点）。

## 验收标准

### 公开 API（AC-01..06）

- **AC-01**：给定用户名可用且密码 ≥8 字符，当 `POST /api/auth/register` 时，响应 201，body 为 `UserProfile`（无 `passwordHash`），Set-Cookie `sid` httpOnly。
- **AC-02**：给定用户名已存在，当 `POST /api/auth/register` 时，响应 409 `USERNAME_TAKEN`。
- **AC-03**：给定用户名格式非法或长度越界，当 `POST /api/auth/register` 时，响应 400 `INVALID_QUERY`；给定密码 <8 字符，响应 400 `PASSWORD_TOO_WEAK`。
- **AC-04**：给定正确凭据，当 `POST /api/auth/login` 时，响应 200 + `UserProfile` + Set-Cookie `sid`；给定错误密码或不存在的用户，响应 401 `INVALID_CREDENTIALS`。
- **AC-05**：给定已登录会话，当 `GET /api/auth/me` 带 cookie 时，响应 200 + 当前 `UserProfile`；不带 cookie 时，响应 401 `UNAUTHORIZED`。
- **AC-06**：给定已登录会话，当 `POST /api/auth/logout` 时，响应 204 + Set-Cookie 过期；之后再 `GET /api/auth/me` 响应 401。

### 个人中心（AC-07..09）

- **AC-07**：给定未登录会话，当调 `PATCH /api/me/password` 或 `PATCH /api/me/profile` 时，响应 401 `UNAUTHORIZED`。
- **AC-08**：给定 `oldPassword` 不匹配，当 `PATCH /api/me/password` 时，响应 401 `INVALID_CREDENTIALS`；给定正确旧密码与新密码，响应 200 + `UserProfile`，旧密码登录失败、新密码登录成功。
- **AC-09**：给定登录用户，当 `PATCH /api/me/profile` 传 `{ nickname }` 时，响应 200 + 更新后的 `UserProfile`。

### 管理员（AC-10..15）

- **AC-10**：给定未登录会话，当调 `/api/admin/users` 时，响应 401 `UNAUTHORIZED`；给定已登录非 admin，响应 403 `FORBIDDEN`。
- **AC-11**：给定 admin 登录，当 `GET /api/admin/users?page=1&pageSize=10` 时，响应 200 + `AdminUserView[]` + pagination（含 role/isActive，无 passwordHash）。
- **AC-12**：给定 admin 登录，当 `GET /api/admin/users?role=user&isActive=1` 时，响应仅符合过滤条件的用户。
- **AC-13**：给定 admin 登录，当 `PATCH /api/admin/users/{id}` 改其他用户 role 时，响应 200 + 更新后的 `AdminUserView`；改自己 role 时响应 403 `SELF_ROLE_CHANGE_FORBIDDEN`。
- **AC-14**：给定 admin 登录，当 `POST /api/admin/users/{id}/password` 时，响应 200 + `UserProfile`，该用户可用新密码登录。
- **AC-15**：给定 admin 停用某用户（`isActive=0`），当该用户带旧 session cookie 调 `GET /api/auth/me` 时，响应 401（session 立即失效）。

### seed + 工具 + 契约（AC-16..18）

- **AC-16**：给定首次启动且 users 表为空，当初始化完成时，恰好 4 个用户（admin/alice/bob/carol），密码全部 scrypt 哈希；二次启动数量不变（幂等）。
- **AC-17**：`hashPassword` 输出 `scrypt$<salt>$<hash>` 格式；`verifyPassword` 对正确密码返回 true、错误密码返回 false；`generateSessionId` 返回 43 字符 base64url。
- **AC-18**：`contracts/openapi.yaml` 含 `cookieAuth` securityScheme 与 9 个新端点定义；002 公开端点不标 security（保持公开）。

## 验证映射

| AC    | 验证方式            | 命令或可复现步骤                                       | 结果 / 证据 |
| ----- | ------------------- | ------------------------------------------------------ | ----------- |
| AC-01 | API / Contract Test | `npm run test --workspace backend`，注册成功断言       | 待补充      |
| AC-02 | API / Contract Test | 重复注册断言 409 `USERNAME_TAKEN`                      | 待补充      |
| AC-03 | API / Contract Test | 非法用户名/密码断言 400                                | 待补充      |
| AC-04 | API / Contract Test | 正确/错误登录断言 200/401                              | 待补充      |
| AC-05 | API / Contract Test | 带/不带 cookie 调 `/api/auth/me` 断言 200/401          | 待补充      |
| AC-06 | API / Contract Test | logout 后 cookie 失效断言                              | 待补充      |
| AC-07 | API / Contract Test | 未登录调 `/api/me/*` 断言 401                          | 待补充      |
| AC-08 | API / Contract Test | 旧密码错断言 401；成功后旧密码登录失败、新密码登录成功 | 待补充      |
| AC-09 | API / Contract Test | 改 nickname 断言 200 + 更新                            | 待补充      |
| AC-10 | API / Contract Test | 未登录 401 + 非 admin 403                              | 待补充      |
| AC-11 | API / Contract Test | admin 列表断言分页 + 字段                              | 待补充      |
| AC-12 | API / Contract Test | role/active 过滤断言                                   | 待补充      |
| AC-13 | API / Contract Test | 改他人 role 200 + 改自己 role 403                      | 待补充      |
| AC-14 | API / Contract Test | 重置密码后新密码可登录                                 | 待补充      |
| AC-15 | API / Contract Test | 停用用户后旧 session 失效                              | 待补充      |
| AC-16 | Service Test        | 二次启动 users 数量不变                                | 待补充      |
| AC-17 | Unit Test           | `password.util.test.mts` 三函数断言                    | 待补充      |
| AC-18 | Contract Check      | `contracts/openapi.yaml` 含 cookieAuth + 9 端点        | 待补充      |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-07-23-003-user-identity-backend.md`。
- `npm run check`：待执行（实现完成后填）。
- 人工验收：不适用（仅后端，无 UI）。
- 已知限制：CSRF Origin 检查、登录限流、session 滑动续期、独立 audit 表、邮箱字段均为 follow-up 或明确不做。
```

- [ ] **Step 2: 跑 format + 提交**

```bash
npm run format
git add specs/003-user-identity.md
git commit -m "docs(specs): add 003 user identity spec"
```

---

### Task 2: 密码工具 + 单元测试（TDD）

**Files:**

- Create: `backend/src/utils/password.ts`
- Create: `backend/test/password.util.test.mts`

**Interfaces:**

- Produces: `hashPassword(plain): string`、`verifyPassword(plain, stored): boolean`、`generateSessionId(): string`，供 Task 6/7 的 AuthService 使用。

- [ ] **Step 1: 写失败测试 `backend/test/password.util.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  generateSessionId,
  hashPassword,
  verifyPassword,
} from "../src/utils/password.ts";

test("hashPassword returns scrypt$salt$hash format", () => {
  const stored = hashPassword("admin12345");
  assert.ok(stored.startsWith("scrypt$"));
  const parts = stored.split("$");
  assert.equal(parts.length, 3);
  assert.equal(parts[0], "scrypt");
  assert.ok(parts[1].length > 0, "salt non-empty");
  assert.ok(parts[2].length > 0, "hash non-empty");
});

test("verifyPassword returns true for correct password, false for wrong", () => {
  const stored = hashPassword("admin12345");
  assert.equal(verifyPassword("admin12345", stored), true);
  assert.equal(verifyPassword("wrong-password", stored), false);
});

test("hashPassword generates unique salts for same password", () => {
  const a = hashPassword("same-password");
  const b = hashPassword("same-password");
  assert.notEqual(a, b, "salt must be random");
  assert.equal(verifyPassword("same-password", a), true);
  assert.equal(verifyPassword("same-password", b), true);
});

test("generateSessionId returns 43-char base64url", () => {
  const sid = generateSessionId();
  assert.equal(sid.length, 43);
  assert.match(sid, /^[A-Za-z0-9_-]+$/);
});

test("generateSessionId is unique across calls", () => {
  const set = new Set<string>();
  for (let i = 0; i < 100; i++) set.add(generateSessionId());
  assert.equal(set.size, 100);
});

test("verifyPassword returns false for malformed stored value", () => {
  assert.equal(verifyPassword("x", "not-a-valid-format"), false);
  assert.equal(verifyPassword("x", "scrypt$only-one-part"), false);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace backend`
Expected: FAIL（`Cannot find module '../src/utils/password.ts'`）。

- [ ] **Step 3: 写 `backend/src/utils/password.ts`**

```ts
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_N = Number(process.env.SCRYPT_N ?? 16384);
const SCRYPT_R = Number(process.env.SCRYPT_R ?? 8);
const SCRYPT_P = Number(process.env.SCRYPT_P ?? 1);
const KEYLEN = 64;

export function hashPassword(plain: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(plain, salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "base64");
  const expected = Buffer.from(parts[2], "base64");
  if (salt.length === 0 || expected.length === 0) return false;
  const actual = scryptSync(plain, salt, expected.length, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function generateSessionId(): string {
  return randomBytes(32).toString("base64url");
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace backend`
Expected: PASS（6 个用例）。

- [ ] **Step 5: lint + format + 提交**

```bash
npm run lint --workspace backend
npm run format
git add backend/src/utils/password.ts backend/test/password.util.test.mts
git commit -m "feat(backend): add scrypt password util with tests"
```

---

### Task 3: http-error 扩展错误码 + helper

**Files:**

- Modify: `backend/src/utils/http-error.ts`

**Interfaces:**

- Produces: 7 个新错误码常量 + `unauthorized()`/`forbidden()`/`usernameTaken()`/`invalidCredentials()`/`userNotFound()`/`userInactive()`/`passwordTooWeak()`/`selfRoleChangeForbidden()` helper，供后续 Controller/Service 调用。

- [ ] **Step 1: 扩展 `backend/src/utils/http-error.ts`**

在既有 `AppError` 类与 `ERROR_CODES` 常量之后追加：

```ts
// 在 ERROR_CODES 对象里新增 7 个键
export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  USERNAME_TAKEN: "USERNAME_TAKEN",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  USER_INACTIVE: "USER_INACTIVE",
  PASSWORD_TOO_WEAK: "PASSWORD_TOO_WEAK",
  SELF_ROLE_CHANGE_FORBIDDEN: "SELF_ROLE_CHANGE_FORBIDDEN",
} as const;

// 在既有 notFound/invalidQuery 之后追加 helper
export function unauthorized(message = "未登录"): AppError {
  return new AppError(ERROR_CODES.UNAUTHORIZED, 401, message);
}

export function forbidden(message = "无权限"): AppError {
  return new AppError(ERROR_CODES.FORBIDDEN, 403, message);
}

export function usernameTaken(): AppError {
  return new AppError(ERROR_CODES.USERNAME_TAKEN, 409, "用户名已存在");
}

export function invalidCredentials(): AppError {
  return new AppError(ERROR_CODES.INVALID_CREDENTIALS, 401, "用户名或密码错误");
}

export function userNotFound(): AppError {
  return new AppError(ERROR_CODES.USER_NOT_FOUND, 404, "用户不存在");
}

export function userInactive(): AppError {
  return new AppError(ERROR_CODES.USER_INACTIVE, 403, "账号已被停用");
}

export function passwordTooWeak(): AppError {
  return new AppError(ERROR_CODES.PASSWORD_TOO_WEAK, 400, "密码长度需 8-128");
}

export function selfRoleChangeForbidden(): AppError {
  return new AppError(
    ERROR_CODES.SELF_ROLE_CHANGE_FORBIDDEN,
    403,
    "不能修改自己的角色或激活状态",
  );
}
```

- [ ] **Step 2: 跑 lint + build + test 确认无回归**

```bash
npm run lint --workspace backend
npm run build --workspace backend
npm run test --workspace backend
```

Expected: 全部 PASS（002 既有 17 个测试 + Task 2 新增 6 个 = 23 个）。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/utils/http-error.ts
git commit -m "feat(backend): extend error codes and helpers for auth"
```

---

### Task 4: interface.ts 类型扩展

**Files:**

- Modify: `backend/src/interface.ts`

**Interfaces:**

- Produces: `Role`、`User`、`Session`、`UserProfile`、`AdminUserView` 类型，供 entity/service/controller 共用。

- [ ] **Step 1: 在 `backend/src/interface.ts` 末尾追加**

```ts
export type Role = "user" | "admin";

export interface User {
  id: number;
  username: string;
  passwordHash: string;
  role: Role;
  nickname: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  sid: string;
  userId: number;
  createdAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
}

export interface UserProfile {
  id: number;
  username: string;
  role: Role;
  nickname: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AdminUserView = UserProfile;
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS（无类型错误）。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/interface.ts
git commit -m "feat(backend): add user/session/userProfile types"
```

---

### Task 5: 数据库表 + seed users

**Files:**

- Modify: `backend/src/entity/database.service.ts`

**Interfaces:**

- Produces: `users` + `sessions` 表 `CREATE TABLE IF NOT EXISTS`；首次启动两表均空时 seed 4 用户；启动时清理过期 session。

- [ ] **Step 1: 修改 `backend/src/entity/database.service.ts`**

在 002 既有的 `CREATE TABLE matches (...);` 之后，新增 `users` + `sessions` 建表语句；在 002 seed 块之后，新增 `seedUsers` 逻辑：

```ts
// 顶部 import 新增
import { hashPassword } from "../utils/password.ts";

// 在 initialize() 的 db.exec(`...matches...`); 之后追加：
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    nickname TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active);
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
`);

// 启动时清理过期 session
db.exec(`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`);

// 在 002 seed 块（if (total === 0) { ... }）之后追加：
const userCount = (
  db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }
).n;
if (userCount === 0) {
  const insertUser = db.prepare(
    `INSERT INTO users (username, password_hash, role, nickname) VALUES (?, ?, ?, ?)`,
  );
  insertUser.run("admin", hashPassword("admin12345"), "admin", "管理员");
  insertUser.run("alice", hashPassword("alice12345"), "user", "爱丽丝");
  insertUser.run("bob", hashPassword("bob12345"), "user", "鲍勃");
  insertUser.run("carol", hashPassword("carol12345"), "user", "卡罗尔");
}
```

> 注：`hashPassword` 同步函数，不阻塞 `initialize` async 流程；执行仅 4 次约 200-400ms 可接受。

- [ ] **Step 2: 跑 build + 既有 backend 测试确认 002 无回归**

```bash
npm run build --workspace backend
npm run test --workspace backend
```

Expected: PASS（002 既有 17 个 + Task 2 密码 6 个 = 23 个）。

- [ ] **Step 3: 临时手动验证 seed（可选）**

```bash
# 起后端、查 /api/health、然后停；检查 users 表是否插入 4 行
node -e "
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const p = spawn(process.execPath, ['backend/bootstrap.js'], { env: { ...process.env, NODE_ENV: 'production', BACKEND_PORT: '7301', DATABASE_PATH: './data/003-seed-test.sqlite' } });
setTimeout(() => { p.kill(); const db = new DatabaseSync('./data/003-seed-test.sqlite'); const rows = db.prepare('SELECT username, role FROM users').all(); console.log(JSON.stringify(rows)); db.close(); require('node:fs').rmSync('./data/003-seed-test.sqlite', { force: true }); }, 3000);
"
```

Expected: 输出 4 行 `[{"username":"admin","role":"admin"},{"username":"alice","role":"user"},{"username":"bob","role":"user"},{"username":"carol","role":"user"}]`。

- [ ] **Step 4: format + 提交**

```bash
npm run format
git add backend/src/entity/database.service.ts
git commit -m "feat(backend): add users/sessions tables and seed users"
```

---

### Task 6: UserService entity（users 表 CRUD）

**Files:**

- Create: `backend/src/entity/user.service.ts`

**Interfaces:**

- Produces: `UserService` class（@Provide），方法签名见 File Structure 的 Interfaces 段；供 Task 8/9/10 的 service/controller 调用。

- [ ] **Step 1: 写 `backend/src/entity/user.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { AdminUserView, Role, User, UserProfile } from "../interface";
import { userNotFound } from "../utils/http-error";

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  nickname: string;
  is_active: number;
  created_at: string;
  updated_at: string;
};

@Provide()
export class UserService {
  @Inject()
  database: DatabaseService;

  findById(id: number): User | null {
    const row = this.database.database
      .prepare(
        `SELECT id, username, password_hash, role, nickname, is_active, created_at, updated_at
         FROM users WHERE id = ?`,
      )
      .get(id) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  findByUsername(username: string): User | null {
    const row = this.database.database
      .prepare(
        `SELECT id, username, password_hash, role, nickname, is_active, created_at, updated_at
         FROM users WHERE username = ?`,
      )
      .get(username) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  create(input: {
    username: string;
    passwordHash: string;
    role: Role;
    nickname: string;
  }): User {
    const result = this.database.database
      .prepare(
        `INSERT INTO users (username, password_hash, role, nickname) VALUES (?, ?, ?, ?)`,
      )
      .run(input.username, input.passwordHash, input.role, input.nickname);
    return this.findById(Number(result.lastInsertRowid))!;
  }

  listWithFilters(filters: {
    page: number;
    pageSize: number;
    role?: Role;
    isActive?: boolean;
  }): {
    data: AdminUserView[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (filters.role) {
      where.push("role = ?");
      params.push(filters.role);
    }
    if (filters.isActive !== undefined) {
      where.push("is_active = ?");
      params.push(filters.isActive ? 1 : 0);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM users ${whereSql}`)
        .get(...params) as { n: number }
    ).n;
    const rows = this.database.database
      .prepare(
        `SELECT id, username, password_hash, role, nickname, is_active, created_at, updated_at
         FROM users ${whereSql}
         ORDER BY id ASC
         LIMIT ? OFFSET ?`,
      )
      .all(
        ...params,
        filters.pageSize,
        (filters.page - 1) * filters.pageSize,
      ) as UserRow[];
    return {
      data: rows.map((r) => toUserProfile(mapUser(r))),
      pagination: { page: filters.page, pageSize: filters.pageSize, total },
    };
  }

  updatePassword(id: number, passwordHash: string): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(passwordHash, id);
    if (result.changes === 0) throw userNotFound();
  }

  updateProfile(id: number, nickname: string): UserProfile {
    const result = this.database.database
      .prepare(
        `UPDATE users SET nickname = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(nickname, id);
    if (result.changes === 0) throw userNotFound();
    return toUserProfile(this.findById(id)!);
  }

  updateRole(id: number, role: Role): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(role, id);
    if (result.changes === 0) throw userNotFound();
  }

  setActive(id: number, isActive: boolean): void {
    const result = this.database.database
      .prepare(
        `UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .run(isActive ? 1 : 0, id);
    if (result.changes === 0) throw userNotFound();
  }
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: row.role as Role,
    nickname: row.nickname,
    isActive: row.is_active === 1,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    updatedAt: new Date(`${row.updated_at.replace(" ", "T")}Z`).toISOString(),
  };
}

export function toUserProfile(user: User): UserProfile {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    nickname: user.nickname,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/entity/user.service.ts
git commit -m "feat(backend): add UserService entity CRUD"
```

---

### Task 7: SessionService entity（sessions 表 CRUD）

**Files:**

- Create: `backend/src/entity/session.service.ts`

**Interfaces:**

- Produces: `SessionService` class（@Provide），含 `create`/`findUserBySid`/`deleteBySid`/`deleteByUserId`/`deleteExpired`。

- [ ] **Step 1: 写 `backend/src/entity/session.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { generateSessionId } from "../utils/password.ts";
import { Session, User } from "../interface";
import { UserService } from "./user.service";

type SessionRow = {
  sid: string;
  user_id: number;
  created_at: string;
  expires_at: string;
  ip: string | null;
  user_agent: string | null;
};

@Provide()
export class SessionService {
  @Inject()
  database: DatabaseService;

  @Inject()
  userService: UserService;

  create(input: {
    userId: number;
    expiresAt: string;
    ip?: string;
    userAgent?: string;
  }): string {
    const sid = generateSessionId();
    this.database.database
      .prepare(
        `INSERT INTO sessions (sid, user_id, created_at, expires_at, ip, user_agent)
         VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?)`,
      )
      .run(
        sid,
        input.userId,
        input.expiresAt,
        input.ip ?? null,
        input.userAgent ?? null,
      );
    return sid;
  }

  findUserBySid(sid: string): { user: User; session: Session } | null {
    const row = this.database.database
      .prepare(
        `SELECT sid, user_id, created_at, expires_at, ip, user_agent
         FROM sessions WHERE sid = ? AND expires_at > CURRENT_TIMESTAMP`,
      )
      .get(sid) as SessionRow | undefined;
    if (!row) return null;
    const user = this.userService.findById(row.user_id);
    if (!user || !user.isActive) return null;
    return { user, session: mapSession(row) };
  }

  deleteBySid(sid: string): void {
    this.database.database
      .prepare(`DELETE FROM sessions WHERE sid = ?`)
      .run(sid);
  }

  deleteByUserId(userId: number): void {
    this.database.database
      .prepare(`DELETE FROM sessions WHERE user_id = ?`)
      .run(userId);
  }

  deleteExpired(): number {
    const result = this.database.database
      .prepare(`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`)
      .run();
    return Number(result.changes);
  }
}

function mapSession(row: SessionRow): Session {
  return {
    sid: row.sid,
    userId: row.user_id,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    ip: row.ip,
    userAgent: row.user_agent,
  };
}
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/entity/session.service.ts
git commit -m "feat(backend): add SessionService entity CRUD"
```

---

### Task 8: AuthService（register/login/logout/changePassword 业务编排）

**Files:**

- Create: `backend/src/service/auth.service.ts`

**Interfaces:**

- Consumes: `UserService`、`SessionService`、`hashPassword`/`verifyPassword`、`invalidCredentials`/`userInactive`/`passwordTooWeak`。
- Produces: `AuthService` class（@Provide），含 `register`/`login`/`logout`/`changePassword`。

- [ ] **Step 1: 写 `backend/src/service/auth.service.ts`**

```ts
import { Config, Inject, Provide } from "@midwayjs/core";
import { UserService } from "../entity/user.service";
import { SessionService } from "../entity/session.service";
import { toUserProfile } from "../entity/user.service";
import { hashPassword, verifyPassword } from "../utils/password.ts";
import {
  invalidCredentials,
  passwordTooWeak,
  userInactive,
} from "../utils/http-error";
import { Role, UserProfile } from "../interface";

@Provide()
export class AuthService {
  @Inject()
  userService: UserService;

  @Inject()
  sessionService: SessionService;

  @Config("auth.sessionTtlSeconds")
  sessionTtlSeconds: number;

  register(
    username: string,
    password: string,
    nickname?: string,
  ): {
    user: UserProfile;
    sid: string;
    maxAge: number;
  } {
    if (password.length < 8 || password.length > 128) throw passwordTooWeak();
    const user = this.userService.create({
      username,
      passwordHash: hashPassword(password),
      role: "user" as Role,
      nickname: nickname?.trim() || username,
    });
    const sid = this.sessionService.create({
      userId: user.id,
      expiresAt: this.computeExpiresAt(),
    });
    return { user: toUserProfile(user), sid, maxAge: this.sessionTtlSeconds };
  }

  login(
    username: string,
    password: string,
  ): {
    user: UserProfile;
    sid: string;
    maxAge: number;
  } {
    const user = this.userService.findByUsername(username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw invalidCredentials();
    }
    if (!user.isActive) throw userInactive();
    const sid = this.sessionService.create({
      userId: user.id,
      expiresAt: this.computeExpiresAt(),
    });
    return { user: toUserProfile(user), sid, maxAge: this.sessionTtlSeconds };
  }

  logout(sid: string): void {
    this.sessionService.deleteBySid(sid);
  }

  changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
  ): UserProfile {
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw passwordTooWeak();
    }
    const user = this.userService.findById(userId);
    if (!user || !verifyPassword(oldPassword, user.passwordHash)) {
      throw invalidCredentials();
    }
    this.userService.updatePassword(userId, hashPassword(newPassword));
    return toUserProfile(this.userService.findById(userId)!);
  }

  private computeExpiresAt(): string {
    return new Date(Date.now() + this.sessionTtlSeconds * 1000)
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "Z");
  }
}
```

> 注：`computeExpiresAt` 返回 SQLite `CURRENT_TIMESTAMP` 兼容的 ISO 字符串（`YYYY-MM-DD HH:MM:SSZ`），便于与 SQL `CURRENT_TIMESTAMP` 比对。

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/service/auth.service.ts
git commit -m "feat(backend): add AuthService business orchestration"
```

---

### Task 9: UserBizService（管理员 + 个人中心业务编排）

**Files:**

- Create: `backend/src/service/user.service.ts`

**Interfaces:**

- Consumes: `UserService`（entity）、`selfRoleChangeForbidden`/`userNotFound`。
- Produces: `UserBizService` class（@Provide），含 `listUsers`/`getUser`/`updateProfile`/`adminUpdateUser`/`adminResetPassword`。

- [ ] **Step 1: 写 `backend/src/service/user.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { UserService, toUserProfile } from "../entity/user.service";
import { hashPassword } from "../utils/password.ts";
import { selfRoleChangeForbidden, userNotFound } from "../utils/http-error";
import { AdminUserView, Role, UserProfile } from "../interface";

@Provide()
export class UserBizService {
  @Inject()
  userService: UserService;

  listUsers(filters: {
    page: number;
    pageSize: number;
    role?: Role;
    isActive?: boolean;
  }): {
    data: AdminUserView[];
    pagination: { page: number; pageSize: number; total: number };
  } {
    return this.userService.listWithFilters(filters);
  }

  getUser(id: number): AdminUserView {
    const user = this.userService.findById(id);
    if (!user) throw userNotFound();
    return toUserProfile(user);
  }

  updateProfile(userId: number, input: { nickname?: string }): UserProfile {
    const current = this.userService.findById(userId);
    if (!current) throw userNotFound();
    const nickname = input.nickname?.trim();
    if (nickname && nickname !== current.nickname) {
      return this.userService.updateProfile(userId, nickname);
    }
    return toUserProfile(current);
  }

  adminUpdateUser(
    targetId: number,
    input: { role?: Role; isActive?: boolean; nickname?: string },
    operatorId: number,
  ): AdminUserView {
    const target = this.userService.findById(targetId);
    if (!target) throw userNotFound();
    if (targetId === operatorId) {
      if (input.role !== undefined || input.isActive !== undefined) {
        throw selfRoleChangeForbidden();
      }
    }
    if (input.role !== undefined && input.role !== target.role) {
      this.userService.updateRole(targetId, input.role);
    }
    if (input.isActive !== undefined && input.isActive !== target.isActive) {
      this.userService.setActive(targetId, input.isActive);
    }
    if (input.nickname !== undefined && input.nickname !== target.nickname) {
      this.userService.updateProfile(targetId, input.nickname);
    }
    return toUserProfile(this.userService.findById(targetId)!);
  }

  adminResetPassword(
    targetId: number,
    newPassword: string,
    _operatorId: number,
  ): UserProfile {
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw userNotFound();
    }
    const target = this.userService.findById(targetId);
    if (!target) throw userNotFound();
    this.userService.updatePassword(targetId, hashPassword(newPassword));
    return toUserProfile(this.userService.findById(targetId)!);
  }
}
```

> 注：`adminResetPassword` 的 `passwordTooWeak` 应该用 `passwordTooWeak()` 而非 `userNotFound()`——此处修正：把 `throw userNotFound()` 改为 `throw passwordTooWeak()`。用编辑工具修正后再 commit。

- [ ] **Step 2: 修正 `passwordTooWeak` 引用**

```bash
# 用编辑工具把 adminResetPassword 内的 throw userNotFound()（密码长度校验那行）
# 改成 throw passwordTooWeak()，并在 import 里加 passwordTooWeak
```

实际修正后的 `adminResetPassword`：

```ts
import {
  passwordTooWeak,
  selfRoleChangeForbidden,
  userNotFound,
} from "../utils/http-error";

// ...
adminResetPassword(
  targetId: number,
  newPassword: string,
  _operatorId: number,
): UserProfile {
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw passwordTooWeak();
  }
  const target = this.userService.findById(targetId);
  if (!target) throw userNotFound();
  this.userService.updatePassword(targetId, hashPassword(newPassword));
  return toUserProfile(this.userService.findById(targetId)!);
}
```

- [ ] **Step 3: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 4: format + 提交**

```bash
npm run format
git add backend/src/service/user.service.ts
git commit -m "feat(backend): add UserBizService for admin and profile ops"
```

---

### Task 10: AuthContext helper + ctx 类型扩展

**Files:**

- Create: `backend/src/utils/auth-context.ts`

**Interfaces:**

- Produces: `AuthContext` 类型扩展 + `getUser`/`requireUser`/`requireRole` helper，供 Controller 调用。

- [ ] **Step 1: 写 `backend/src/utils/auth-context.ts`**

```ts
import type { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState } from "koa";
import type { Role, User } from "../interface";
import { unauthorized, forbidden } from "./http-error";

export type AuthedContext = IMidwayKoaContext<DefaultState> & {
  user: User | null;
};

export function getUser(ctx: AuthedContext): User | null {
  return ctx.user;
}

export function requireUser(ctx: AuthedContext): User {
  if (!ctx.user) throw unauthorized();
  return ctx.user;
}

export function requireRole(ctx: AuthedContext, role: Role): User {
  const user = requireUser(ctx);
  if (user.role !== role) throw forbidden(`需要 ${role} 角色`);
  return user;
}
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/utils/auth-context.ts
git commit -m "feat(backend): add auth context helpers"
```

---

### Task 11: AuthMiddleware

**Files:**

- Create: `backend/src/middleware/auth.middleware.ts`
- Modify: `backend/src/configuration.ts`

**Interfaces:**

- Consumes: `SessionService`（@Inject）。
- Produces: `AuthMiddleware` class（@Provide），`resolve()` 返回 koa middleware，读 cookie `sid` → 查 session → 注入 `ctx.user`；未登录 `ctx.user = null`。

- [ ] **Step 1: 写 `backend/src/middleware/auth.middleware.ts`**

```ts
import { Provide, Inject } from "@midwayjs/core";
import { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState, Middleware } from "koa";
import { SessionService } from "../entity/session.service";
import type { User } from "../interface";

type AuthExt = { user: User | null };

@Provide()
export class AuthMiddleware {
  @Inject()
  sessionService: SessionService;

  resolve(): Middleware<DefaultState, IMidwayKoaContext> {
    return async (ctx, next) => {
      const authCtx = ctx as IMidwayKoaContext & AuthExt;
      const sid = ctx.cookies.get("sid");
      if (sid) {
        const result = this.sessionService.findUserBySid(sid);
        authCtx.user = result ? result.user : null;
      } else {
        authCtx.user = null;
      }
      await next();
    };
  }
}
```

- [ ] **Step 2: 修改 `backend/src/configuration.ts` 注册中间件**

把 `app.useMiddleware([RequestContextMiddleware] as unknown as Parameters<...>[0]);` 改为：

```ts
app.useMiddleware([
  RequestContextMiddleware,
  AuthMiddleware,
] as unknown as Parameters<typeof app.useMiddleware>[0]);
```

并在 import 段加：

```ts
import { AuthMiddleware } from "./middleware/auth.middleware";
```

- [ ] **Step 3: 修改 `backend/src/config/config.default.ts` 加 auth 配置**

在 export default 对象里加：

```ts
auth: {
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 7 * 24 * 3600),
  cookieName: process.env.SESSION_COOKIE_NAME ?? "sid",
  cookieOpts: {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Number(process.env.SESSION_TTL_SECONDS ?? 7 * 24 * 3600),
  },
},
```

- [ ] **Step 4: lint + build + 既有测试确认无回归**

```bash
npm run lint --workspace backend
npm run build --workspace backend
npm run test --workspace backend
```

Expected: PASS（002 既有 17 + 密码 6 = 23 个；AuthMiddleware 注册后 /api/tournaments 等公开端点应仍 200，因为 ctx.user=null 不抛错）。

- [ ] **Step 5: format + 提交**

```bash
npm run format
git add backend/src/middleware/auth.middleware.ts backend/src/configuration.ts backend/src/config/config.default.ts
git commit -m "feat(backend): add AuthMiddleware and register after RequestContext"
```

---

### Task 12: AuthController（register/login/logout/me）

**Files:**

- Create: `backend/src/controller/auth.controller.ts`

**Interfaces:**

- Consumes: `AuthService`、`AuthedContext`、`requireUser`、`getUser`。
- Produces: 4 个端点（register/login/logout/me）。

- [ ] **Step 1: 写 `backend/src/controller/auth.controller.ts`**

```ts
import { Body, Config, Controller, Get, Inject, Post } from "@midwayjs/core";
import { AuthService } from "../service/auth.service";
import {
  type AuthedContext,
  getUser,
  requireUser,
} from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import { toUserProfile } from "../entity/user.service";

@Controller("/api/auth")
export class AuthController {
  @Inject()
  authService: AuthService;

  @Config("auth")
  authConfig: {
    sessionTtlSeconds: number;
    cookieName: string;
    cookieOpts: {
      httpOnly: boolean;
      sameSite: "lax" | "strict" | "none";
      path: string;
      secure: boolean;
      maxAge: number;
    };
  };

  @Post("/register")
  async register(@Body() body: unknown) {
    const input = parseAuthInput(body);
    const result = this.authService.register(
      input.username,
      input.password,
      input.nickname,
    );
    this.setSessionCookie(result.sid);
    return { data: result.user };
  }

  @Post("/login")
  async login(@Body() body: unknown) {
    const input = parseAuthInput(body);
    const result = this.authService.login(input.username, input.password);
    this.setSessionCookie(result.sid);
    return { data: result.user };
  }

  @Post("/logout")
  async logout(ctx: AuthedContext) {
    const sid = ctx.cookies.get("sid");
    if (sid) this.authService.logout(sid);
    ctx.cookies.set(this.authConfig.cookieName, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
    });
    ctx.status = 204;
    return;
  }

  @Get("/me")
  async me(ctx: AuthedContext) {
    const user = requireUser(ctx);
    return { data: toUserProfile(user) };
  }

  private setSessionCookie(sid: string): void {
    // ctx.cookies 在 controller 实例化时未直接持有；用 @Inject ctx 或在方法内取
    // Midway Controller 方法可以接收 ctx 作为第一个参数
    // 这里用 helper：在方法内取 ctx
    // 注：register/login 上述签名需要改成 (ctx, body)，见 Step 2 修正
  }

  // ... 见 Step 2 完整修正
}
```

> 注：上面是骨架。Midway 的 `@Body()` 注入 + ctx 访问方式需要确认。Midway Controller 方法可以同时接收 ctx 与 body：`async register(ctx: AuthedContext, @Body() body: unknown)`。Step 2 写完整修正版。

- [ ] **Step 2: 写完整修正版**

```ts
import { Body, Config, Controller, Get, Inject, Post } from "@midwayjs/core";
import type { IMidwayKoaContext } from "@midwayjs/koa";
import { AuthService } from "../service/auth.service";
import { type AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import { toUserProfile } from "../entity/user.service";

interface AuthInput {
  username: string;
  password: string;
  nickname?: string;
}

function parseAuthInput(body: unknown): AuthInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const username = b.username;
  const password = b.password;
  if (typeof username !== "string" || typeof password !== "string") {
    throw invalidQuery("username 与 password 必须为字符串");
  }
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
    throw invalidQuery("username 需 3-32 字符且仅含字母数字下划线");
  }
  const nickname =
    typeof b.nickname === "string" && b.nickname.trim()
      ? b.nickname.trim()
      : undefined;
  return { username, password, nickname };
}

function setSessionCookie(
  ctx: IMidwayKoaContext,
  cookieName: string,
  sid: string,
  maxAge: number,
  secure: boolean,
): void {
  ctx.cookies.set(cookieName, sid, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge,
  });
}

@Controller("/api/auth")
export class AuthController {
  @Inject()
  authService: AuthService;

  @Config("auth")
  authConfig: {
    sessionTtlSeconds: number;
    cookieName: string;
    cookieOpts: { secure: boolean; maxAge: number };
  };

  @Post("/register", { middleware: [] })
  async register(ctx: IMidwayKoaContext, @Body() body: unknown) {
    const input = parseAuthInput(body);
    if (input.password.length < 8 || input.password.length > 128) {
      throw invalidQuery("password 需 8-128 字符");
    }
    const result = this.authService.register(
      input.username,
      input.password,
      input.nickname,
    );
    setSessionCookie(
      ctx,
      this.authConfig.cookieName,
      result.sid,
      this.authConfig.cookieOpts.maxAge,
      this.authConfig.cookieOpts.secure,
    );
    ctx.status = 201;
    return { data: result.user };
  }

  @Post("/login", { middleware: [] })
  async login(ctx: IMidwayKoaContext, @Body() body: unknown) {
    const input = parseAuthInput(body);
    const result = this.authService.login(input.username, input.password);
    setSessionCookie(
      ctx,
      this.authConfig.cookieName,
      result.sid,
      this.authConfig.cookieOpts.maxAge,
      this.authConfig.cookieOpts.secure,
    );
    return { data: result.user };
  }

  @Post("/logout", { middleware: [] })
  async logout(ctx: IMidwayKoaContext) {
    const sid = ctx.cookies.get(this.authConfig.cookieName);
    if (sid) this.authService.logout(sid);
    ctx.cookies.set(this.authConfig.cookieName, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
    });
    ctx.status = 204;
    return;
  }

  @Get("/me", { middleware: [] })
  async me(ctx: AuthedContext) {
    const user = requireUser(ctx);
    return { data: toUserProfile(user) };
  }
}
```

> 注：`password.length < 8` 校验在 Controller 提前抛 `INVALID_QUERY`，是因为 002 既有 `parseCourseInput` 模式把输入校验留在 controller。也可以让 AuthService 抛 `PASSWORD_TOO_WEAK`——但这样会双重校验。**修正**：Controller 只做"非空 + 类型"校验，密码长度校验留给 Service 抛 `passwordTooWeak()`（更语义化）。把 `if (input.password.length < 8 || input.password.length > 128) throw invalidQuery(...)` 这段从 Controller 删除，依赖 `AuthService.register` 的 `passwordTooWeak()`。

- [ ] **Step 3: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 4: format + 提交**

```bash
npm run format
git add backend/src/controller/auth.controller.ts
git commit -m "feat(backend): add AuthController (register/login/logout/me)"
```

---

### Task 13: MeController（个人中心改密码改昵称）

**Files:**

- Create: `backend/src/controller/me.controller.ts`

**Interfaces:**

- Consumes: `AuthService.changePassword`、`UserBizService.updateProfile`、`requireUser`。

- [ ] **Step 1: 写 `backend/src/controller/me.controller.ts`**

```ts
import { Body, Controller, Inject, Patch } from "@midwayjs/core";
import { AuthService } from "../service/auth.service";
import { UserBizService } from "../service/user.service";
import { type AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

@Controller("/api/me")
export class MeController {
  @Inject()
  authService: AuthService;

  @Inject()
  userBizService: UserBizService;

  @Patch("/password", { middleware: [] })
  async changePassword(ctx: AuthedContext, @Body() body: unknown) {
    const user = requireUser(ctx);
    const input = parseChangePasswordInput(body);
    const updated = this.authService.changePassword(
      user.id,
      input.oldPassword,
      input.newPassword,
    );
    return { data: updated };
  }

  @Patch("/profile", { middleware: [] })
  async updateProfile(ctx: AuthedContext, @Body() body: unknown) {
    const user = requireUser(ctx);
    const input = parseUpdateProfileInput(body);
    const updated = this.userBizService.updateProfile(user.id, input);
    return { data: updated };
  }
}

function parseChangePasswordInput(body: unknown): {
  oldPassword: string;
  newPassword: string;
} {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (typeof b.oldPassword !== "string" || typeof b.newPassword !== "string") {
    throw invalidQuery("oldPassword 与 newPassword 必须为字符串");
  }
  return { oldPassword: b.oldPassword, newPassword: b.newPassword };
}

function parseUpdateProfileInput(body: unknown): { nickname?: string } {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (b.nickname !== undefined && typeof b.nickname !== "string") {
    throw invalidQuery("nickname 必须为字符串");
  }
  return { nickname: b.nickname as string | undefined };
}
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/controller/me.controller.ts
git commit -m "feat(backend): add MeController (change password/profile)"
```

---

### Task 14: AdminUserController（管理员用户管理）

**Files:**

- Create: `backend/src/controller/admin.user.controller.ts`

**Interfaces:**

- Consumes: `UserBizService`、`requireRole`。

- [ ] **Step 1: 写 `backend/src/controller/admin.user.controller.ts`**

```ts
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@midwayjs/core";
import { UserBizService } from "../service/user.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { Role } from "../interface";

@Controller("/api/admin/users")
export class AdminUserController {
  @Inject()
  userBizService: UserBizService;

  @Get("/", { middleware: [] })
  async list(
    ctx: AuthedContext,
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    requireRole(ctx, "admin");
    const filters = parseListFilters(query);
    return this.userBizService.listUsers(filters);
  }

  @Get("/:id", { middleware: [] })
  async getOne(ctx: AuthedContext, @Param() params: { id: string }) {
    requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    return { data: this.userBizService.getUser(id) };
  }

  @Patch("/:id", { middleware: [] })
  async update(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    const input = parseUpdateUserInput(body);
    return {
      data: this.userBizService.adminUpdateUser(id, input, operator.id),
    };
  }

  @Post("/:id/password", { middleware: [] })
  async resetPassword(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    const input = parseResetPasswordInput(body);
    return {
      data: this.userBizService.adminResetPassword(
        id,
        input.newPassword,
        operator.id,
      ),
    };
  }
}

function parseUserIdParam(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("用户 id 必须为正整数");
  return n;
}

function parseListFilters(
  query: Record<string, string | string[] | undefined>,
): {
  page: number;
  pageSize: number;
  role?: Role;
  isActive?: boolean;
} {
  const single = (k: string) => {
    const v = query[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const page = Number(single("page") ?? "1");
  const pageSize = Number(single("pageSize") ?? "20");
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");
  const roleRaw = single("role");
  const role =
    roleRaw === undefined
      ? undefined
      : roleRaw === "user" || roleRaw === "admin"
        ? (roleRaw as Role)
        : (() => {
            throw invalidQuery("role 必须 user 或 admin");
          })();
  const activeRaw = single("active");
  const isActive =
    activeRaw === undefined
      ? undefined
      : activeRaw === "1" || activeRaw === "true"
        ? true
        : activeRaw === "0" || activeRaw === "false"
          ? false
          : (() => {
              throw invalidQuery("active 必须 0/1/true/false");
            })();
  return { page, pageSize: Math.min(pageSize, 100), role, isActive };
}

function parseUpdateUserInput(body: unknown): {
  role?: Role;
  isActive?: boolean;
  nickname?: string;
} {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: { role?: Role; isActive?: boolean; nickname?: string } = {};
  if (b.role !== undefined) {
    if (b.role !== "user" && b.role !== "admin")
      throw invalidQuery("role 必须 user 或 admin");
    result.role = b.role as Role;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== "boolean")
      throw invalidQuery("isActive 必须为布尔");
    result.isActive = b.isActive;
  }
  if (b.nickname !== undefined) {
    if (typeof b.nickname !== "string")
      throw invalidQuery("nickname 必须为字符串");
    result.nickname = b.nickname;
  }
  return result;
}

function parseResetPasswordInput(body: unknown): { newPassword: string } {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (typeof b.newPassword !== "string")
    throw invalidQuery("newPassword 必须为字符串");
  return { newPassword: b.newPassword };
}
```

- [ ] **Step 2: lint + build**

```bash
npm run lint --workspace backend
npm run build --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/src/controller/admin.user.controller.ts
git commit -m "feat(backend): add AdminUserController (list/get/update/resetPassword)"
```

---

### Task 15: OpenAPI 契约扩展

**Files:**

- Modify: `contracts/openapi.yaml`

**Interfaces:**

- Produces: `cookieAuth` securityScheme + 9 个新端点 + 4 个新 schemas（User/AuthRegisterInput/AuthLoginInput/ChangePasswordInput/AdminUpdateUserInput/AdminResetPasswordInput）。

- [ ] **Step 1: 在 `contracts/openapi.yaml` 新增内容**

在 `paths:` 段追加 9 个端点；在 `components:` 段新增 `securitySchemes` + `schemas`。具体 YAML 内容：

```yaml
# paths 段追加
/api/auth/register:
  post:
    operationId: registerUser
    summary: 注册新用户
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/AuthRegisterInput"
    responses:
      "201":
        description: 注册成功
        headers:
          Set-Cookie:
            schema:
              type: string
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "400":
        description: 用户名格式非法或密码长度不足
      "409":
        description: 用户名已存在
/api/auth/login:
  post:
    operationId: loginUser
    summary: 登录
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/AuthLoginInput"
    responses:
      "200":
        description: 登录成功
        headers:
          Set-Cookie:
            schema:
              type: string
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 用户名或密码错误
      "403":
        description: 账号已被停用
/api/auth/logout:
  post:
    operationId: logoutUser
    summary: 登出
    security:
      - cookieAuth: []
    responses:
      "204":
        description: 登出成功
/api/auth/me:
  get:
    operationId: getCurrentUser
    summary: 当前会话用户
    security:
      - cookieAuth: []
    responses:
      "200":
        description: 当前用户
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录
/api/me/password:
  patch:
    operationId: changePassword
    summary: 当前用户改密码
    security:
      - cookieAuth: []
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/ChangePasswordInput"
    responses:
      "200":
        description: 改密成功
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录或旧密码错误
/api/me/profile:
  patch:
    operationId: updateProfile
    summary: 当前用户改昵称
    security:
      - cookieAuth: []
    requestBody:
      required: true
      content:
        application/json:
          schema:
            type: object
            properties:
              nickname:
                type: string
    responses:
      "200":
        description: 更新成功
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录
/api/admin/users:
  get:
    operationId: listUsers
    summary: 管理员列出用户
    security:
      - cookieAuth: []
    parameters:
      - in: query
        name: page
        schema:
          type: integer
          minimum: 1
          default: 1
      - in: query
        name: pageSize
        schema:
          type: integer
          minimum: 1
          maximum: 100
          default: 20
      - in: query
        name: role
        schema:
          type: string
          enum: [user, admin]
      - in: query
        name: active
        schema:
          type: string
          enum: ["0", "1", "true", "false"]
    responses:
      "200":
        description: 用户列表
        content:
          application/json:
            schema:
              type: object
              required: [data, pagination]
              properties:
                data:
                  type: array
                  items:
                    $ref: "#/components/schemas/UserProfile"
                pagination:
                  $ref: "#/components/schemas/Pagination"
      "401":
        description: 未登录
      "403":
        description: 非 admin
/api/admin/users/{id}:
  get:
    operationId: getUser
    summary: 管理员获取单个用户
    security:
      - cookieAuth: []
    parameters:
      - in: path
        name: id
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 用户
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录
      "403":
        description: 非 admin
      "404":
        description: 用户不存在
  patch:
    operationId: updateUser
    summary: 管理员改用户 role/active/nickname
    security:
      - cookieAuth: []
    parameters:
      - in: path
        name: id
        required: true
        schema:
          type: integer
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/AdminUpdateUserInput"
    responses:
      "200":
        description: 更新成功
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录
      "403":
        description: 非 admin 或改自己 role/isActive
      "404":
        description: 用户不存在
/api/admin/users/{id}/password:
  post:
    operationId: resetUserPassword
    summary: 管理员重置用户密码
    security:
      - cookieAuth: []
    parameters:
      - in: path
        name: id
        required: true
        schema:
          type: integer
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/AdminResetPasswordInput"
    responses:
      "200":
        description: 重置成功
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/UserProfile"
      "401":
        description: 未登录
      "403":
        description: 非 admin
      "404":
        description: 用户不存在

# components 段追加
securitySchemes:
  cookieAuth:
    type: apiKey
    in: cookie
    name: sid
schemas:
  UserProfile:
    type: object
    required: [id, username, role, nickname, isActive, createdAt, updatedAt]
    properties:
      id:
        type: integer
      username:
        type: string
      role:
        type: string
        enum: [user, admin]
      nickname:
        type: string
      isActive:
        type: boolean
      createdAt:
        type: string
        format: date-time
      updatedAt:
        type: string
        format: date-time
  AuthRegisterInput:
    type: object
    required: [username, password]
    properties:
      username:
        type: string
        minLength: 3
        maxLength: 32
        pattern: "^[a-zA-Z0-9_]+$"
      password:
        type: string
        minLength: 8
        maxLength: 128
      nickname:
        type: string
  AuthLoginInput:
    type: object
    required: [username, password]
    properties:
      username:
        type: string
      password:
        type: string
  ChangePasswordInput:
    type: object
    required: [oldPassword, newPassword]
    properties:
      oldPassword:
        type: string
      newPassword:
        type: string
        minLength: 8
        maxLength: 128
  AdminUpdateUserInput:
    type: object
    properties:
      role:
        type: string
        enum: [user, admin]
      isActive:
        type: boolean
      nickname:
        type: string
  AdminResetPasswordInput:
    type: object
    required: [newPassword]
    properties:
      newPassword:
        type: string
        minLength: 8
        maxLength: 128
```

- [ ] **Step 2: format + 提交**

```bash
npm run format
git add contracts/openapi.yaml
git commit -m "docs(contracts): add 003 auth endpoints and cookieAuth scheme"
```

---

### Task 16: auth.api.test.mts（auth API 契约测试 — AC-01..06）

**Files:**

- Create: `backend/test/auth.api.test.mts`

**Interfaces:**

- Consumes: Task 12 AuthController 的 4 个端点；spawn 真实后端。
- Produces: AC-01..06 的 HTTP 契约测试证据。

- [ ] **Step 1: 写 `backend/test/auth.api.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";

const BACKEND_DIR = join(import.meta.dirname, "..");

let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7200 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-auth-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath) {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
}

function extractCookie(setCookie: string | null): string {
  if (!setCookie) return "";
  return setCookie.split(";")[0];
}

test("AC-01: register returns 201 + UserProfile + Set-Cookie sid", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "newuser1", password: "password12345" }),
    });
    assert.equal(res.status, 201);
    const setCookie = res.headers.get("set-cookie");
    assert.ok(setCookie?.includes("sid="));
    assert.ok(setCookie?.toLowerCase().includes("httponly"));
    const body = (await res.json()) as { data: Record<string, unknown> };
    assert.equal(body.data.username, "newuser1");
    assert.equal(body.data.role, "user");
    assert.equal(body.data.nickname, "newuser1");
    assert.ok(!("passwordHash" in body.data), "must not leak passwordHash");
  } finally {
    stopServer();
  }
});

test("AC-02: duplicate username returns 409 USERNAME_TAKEN", async () => {
  await startServer();
  try {
    await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password12345" }),
    });
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password12345" }),
    });
    assert.equal(res.status, 409);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "USERNAME_TAKEN");
  } finally {
    stopServer();
  }
});

test("AC-03: invalid username and short password return 400", async () => {
  await startServer();
  try {
    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ab", password: "password12345" }),
    });
    assert.equal(r1.status, 400);
    const r2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "valid_user", password: "short" }),
    });
    assert.equal(r2.status, 400);
    const b2 = (await r2.json()) as { error: { code: string } };
    assert.equal(b2.error.code, "PASSWORD_TOO_WEAK");
  } finally {
    stopServer();
  }
});

test("AC-04: login success and wrong password return 200/401", async () => {
  await startServer();
  try {
    const ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.headers.get("set-cookie")?.includes("sid="));
    const okBody = (await ok.json()) as { data: { username: string } };
    assert.equal(okBody.data.username, "alice");

    const bad = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "wrong-password" }),
    });
    assert.equal(bad.status, 401);
    const badBody = (await bad.json()) as { error: { code: string } };
    assert.equal(badBody.error.code, "INVALID_CREDENTIALS");

    const ghost = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ghostuser", password: "anything" }),
    });
    assert.equal(ghost.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-05: /api/auth/me returns 200 with cookie, 401 without", async () => {
  await startServer();
  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    const cookie = extractCookie(login.headers.get("set-cookie"));
    assert.ok(cookie);

    const withCookie = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(withCookie.status, 200);
    const wb = (await withCookie.json()) as { data: { username: string } };
    assert.equal(wb.data.username, "alice");

    const noCookie = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noCookie.status, 401);
    const nb = (await noCookie.json()) as { error: { code: string } };
    assert.equal(nb.error.code, "UNAUTHORIZED");
  } finally {
    stopServer();
  }
});

test("AC-06: logout invalidates cookie, subsequent /api/auth/me returns 401", async () => {
  await startServer();
  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    const cookie = extractCookie(login.headers.get("set-cookie"));

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(logout.status, 204);

    // logout Set-Cookie expires the sid
    const logoutCookie = logout.headers.get("set-cookie");
    assert.ok(logoutCookie?.toLowerCase().includes("expires"));

    // Reuse the same sid cookie → should be invalid now
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(me.status, 401);
  } finally {
    stopServer();
  }
});
```

- [ ] **Step 2: 跑测试**

```bash
npm run test --workspace backend
```

Expected: PASS（6 个 AC + 之前所有测试）。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/test/auth.api.test.mts
git commit -m "test(backend): add auth API contract tests (AC-01..06)"
```

---

### Task 17: me.api.test.mts（个人中心 — AC-07..09）

**Files:**

- Create: `backend/test/me.api.test.mts`

**Interfaces:**

- Produces: AC-07..09 的 HTTP 契约测试证据。

- [ ] **Step 1: 写 `backend/test/me.api.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7300 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-me-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath) {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
}

function extractCookie(setCookie: string | null): string {
  return setCookie ? setCookie.split(";")[0] : "";
}

async function loginAs(username: string, password: string): Promise<string> {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200);
  return extractCookie(r.headers.get("set-cookie"));
}

test("AC-07: unauthenticated PATCH /api/me/password and /api/me/profile return 401", async () => {
  await startServer();
  try {
    const p = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword: "x", newPassword: "y" }),
    });
    assert.equal(p.status, 401);
    const pr = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "x" }),
    });
    assert.equal(pr.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-08: wrong old password 401; success then old fails, new works", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");

    const bad = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        oldPassword: "wrong",
        newPassword: "newpass12345",
      }),
    });
    assert.equal(bad.status, 401);
    const bb = (await bad.json()) as { error: { code: string } };
    assert.equal(bb.error.code, "INVALID_CREDENTIALS");

    const ok = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        oldPassword: "alice12345",
        newPassword: "newpass12345",
      }),
    });
    assert.equal(ok.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "newpass12345" }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    stopServer();
  }
});

test("AC-09: PATCH /api/me/profile updates nickname", async () => {
  await startServer();
  try {
    const cookie = await loginAs("bob", "bob12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ nickname: "鲍勃改名" }),
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: { nickname: string } };
    assert.equal(b.data.nickname, "鲍勃改名");
  } finally {
    stopServer();
  }
});
```

- [ ] **Step 2: 跑测试**

```bash
npm run test --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/test/me.api.test.mts
git commit -m "test(backend): add me API contract tests (AC-07..09)"
```

---

### Task 18: admin.user.api.test.mts（管理员 — AC-10..15）

**Files:**

- Create: `backend/test/admin.user.api.test.mts`

**Interfaces:**

- Produces: AC-10..15 的 HTTP 契约测试证据。

- [ ] **Step 1: 写 `backend/test/admin.user.api.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7400 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-admin-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath) {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
}

function extractCookie(setCookie: string | null): string {
  return setCookie ? setCookie.split(";")[0] : "";
}

async function loginAs(username: string, password: string): Promise<string> {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200);
  return extractCookie(r.headers.get("set-cookie"));
}

test("AC-10: unauthenticated 401, non-admin 403", async () => {
  await startServer();
  try {
    const noAuth = await fetch(`${baseUrl}/api/admin/users`);
    assert.equal(noAuth.status, 401);

    const userCookie = await loginAs("alice", "alice12345");
    const nonAdmin = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(nonAdmin.status, 403);
    const b = (await nonAdmin.json()) as { error: { code: string } };
    assert.equal(b.error.code, "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-11: admin list returns paged users without passwordHash", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users?page=1&pageSize=10`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: Array<Record<string, unknown>>;
      pagination: { page: number; pageSize: number; total: number };
    };
    assert.equal(b.data.length, 4);
    assert.equal(b.pagination.total, 4);
    for (const u of b.data) {
      assert.ok(!("passwordHash" in u), "must not leak passwordHash");
      assert.ok("role" in u && "isActive" in u);
    }
  } finally {
    stopServer();
  }
});

test("AC-12: role and active filters work", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users?role=user&active=1`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: Array<{ role: string; isActive: boolean }>;
    };
    for (const u of b.data) {
      assert.equal(u.role, "user");
      assert.equal(u.isActive, true);
    }
    // 3 users (alice/bob/carol), admin excluded
    assert.equal(b.data.length, 3);
  } finally {
    stopServer();
  }
});

test("AC-13: admin can change other's role; cannot change own role", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    // promote alice to admin
    const r = await fetch(`${baseUrl}/api/admin/users/2`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ role: "admin" }),
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: { role: string } };
    assert.equal(b.data.role, "admin");

    // admin (id=1) tries to change own role → 403
    const self = await fetch(`${baseUrl}/api/admin/users/1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ role: "user" }),
    });
    assert.equal(self.status, 403);
    const sb = (await self.json()) as { error: { code: string } };
    assert.equal(sb.error.code, "SELF_ROLE_CHANGE_FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-14: admin resets user password; user can login with new password", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users/3/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ newPassword: "bob-new-pass" }),
    });
    assert.equal(r.status, 200);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "bob", password: "bob-new-pass" }),
    });
    assert.equal(newLogin.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "bob", password: "bob12345" }),
    });
    assert.equal(oldLogin.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-15: deactivating user invalidates existing sessions", async () => {
  await startServer();
  try {
    const userCookie = await loginAs("carol", "carol12345");
    const adminCookie = await loginAs("admin", "admin12345");

    // carol can access /api/auth/me
    const me1 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(me1.status, 200);

    // admin deactivates carol (id=4)
    const r = await fetch(`${baseUrl}/api/admin/users/4`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(r.status, 200);

    // carol's existing session now invalid
    const me2 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(me2.status, 401);

    // carol cannot login either
    const loginAttempt = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "carol", password: "carol12345" }),
    });
    assert.equal(loginAttempt.status, 403);
    const la = (await loginAttempt.json()) as { error: { code: string } };
    assert.equal(la.error.code, "USER_INACTIVE");
  } finally {
    stopServer();
  }
});

test("AC-Ad7: target user not found returns 404", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users/999`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 404);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "USER_NOT_FOUND");
  } finally {
    stopServer();
  }
});
```

- [ ] **Step 2: 跑测试**

```bash
npm run test --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/test/admin.user.api.test.mts
git commit -m "test(backend): add admin user API contract tests (AC-10..15+Ad7)"
```

---

### Task 19: seed users 幂等性测试（AC-16）

**Files:**

- Create: `backend/test/seed.users.test.mts`

**Interfaces:**

- Produces: AC-16 证据（首次 4 用户，二次启动数量不变）。

- [ ] **Step 1: 写 `backend/test/seed.users.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");

async function startAndStop(dbPath: string): Promise<void> {
  const port = String(7500 + Math.floor(Math.random() * 999));
  const proc = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", () => {});
  proc.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  const url = `http://127.0.0.1:${port}/api/health`;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) break;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  proc.kill("SIGTERM");
  await new Promise((res) => setTimeout(res, 500));
}

function countUsers(dbPath: string): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }
  ).n;
  db.close();
  return n;
}

test("AC-16: seed users idempotent across two server starts", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "003-seedu-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startAndStop(dbPath);
    assert.equal(countUsers(dbPath), 4);

    await startAndStop(dbPath);
    assert.equal(
      countUsers(dbPath),
      4,
      "second start must not duplicate users",
    );
  } finally {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
});
```

- [ ] **Step 2: 跑测试**

```bash
npm run test --workspace backend
```

Expected: PASS。

- [ ] **Step 3: format + 提交**

```bash
npm run format
git add backend/test/seed.users.test.mts
git commit -m "test(backend): add users seed idempotency test (AC-16)"
```

---

### Task 20: 全量门禁 + spec 验证映射更新 + handoff

**Files:**

- Modify: `specs/003-user-identity.md`

**Interfaces:**

- Produces: `npm run check` 全绿；spec AC-01..18 验证映射表填充证据。

- [ ] **Step 1: 跑全量门禁**

```bash
npm run check
```

Expected: PASS（lint + frontend 21 文件 46 测试 + backend 全部 + build 全绿）。

- [ ] **Step 2: 更新 `specs/003-user-identity.md` 验证映射表**

把 AC-01..18 的"结果 / 证据"列从"待补充"更新为实际证据：

| AC    | 结果 / 证据                                                                              |
| ----- | ---------------------------------------------------------------------------------------- |
| AC-01 | `auth.api.test.mts` AC-01 用例通过                                                       |
| AC-02 | `auth.api.test.mts` AC-02 用例通过（409 USERNAME_TAKEN）                                 |
| AC-03 | `auth.api.test.mts` AC-03 用例通过（400 INVALID_QUERY / PASSWORD_TOO_WEAK）              |
| AC-04 | `auth.api.test.mts` AC-04 用例通过（200/401 INVALID_CREDENTIALS）                        |
| AC-05 | `auth.api.test.mts` AC-05 用例通过（200 带 cookie / 401 不带 + UNAUTHORIZED）            |
| AC-06 | `auth.api.test.mts` AC-06 用例通过                                                       |
| AC-07 | `me.api.test.mts` AC-07 用例通过                                                         |
| AC-08 | `me.api.test.mts` AC-08 用例通过                                                         |
| AC-09 | `me.api.test.mts` AC-09 用例通过                                                         |
| AC-10 | `admin.user.api.test.mts` AC-10 用例通过（401 + 403 FORBIDDEN）                          |
| AC-11 | `admin.user.api.test.mts` AC-11 用例通过（分页 + 无 passwordHash）                       |
| AC-12 | `admin.user.api.test.mts` AC-12 用例通过（role/active 过滤）                             |
| AC-13 | `admin.user.api.test.mts` AC-13 用例通过（改他人 200 + 改自己 403）                      |
| AC-14 | `admin.user.api.test.mts` AC-14 用例通过（新密码可登录 + 旧密码 401）                    |
| AC-15 | `admin.user.api.test.mts` AC-15 用例通过（停用后 session 失效 + 登录 403 USER_INACTIVE） |
| AC-16 | `seed.users.test.mts` 用例通过（4 用户 + 二次启动不变）                                  |
| AC-17 | `password.util.test.mts` 6 用例通过                                                      |
| AC-18 | `contracts/openapi.yaml` 含 cookieAuth + 9 端点（人工查契约文件）                        |

- [ ] **Step 3: 更新 spec 状态**

把 spec 顶部状态从"实现中"改为"已验收（后端 CI 全绿；前端 UI 待后续块）"。

- [ ] **Step 4: 更新 `AGENTS.md` handoff 节**

在"当前进度"节追加 003 后端条目，记录关键决策（cookie + scrypt + sessions 表 + 不动 002）。

- [ ] **Step 5: format + format:check + 提交**

```bash
npm run format
npm run format:check
git add specs/003-user-identity.md AGENTS.md
git commit -m "docs: mark 003 backend verified and update handoff"
```

---

## 自审记录

- **Spec coverage**：AC-01..18 全覆盖（Task 16/17/18/19 测试 + Task 15 契约 + Task 5 seed + Task 2 工具）。BR-A1..A6、BR-M1..M3、BR-Ad1..6 均有对应 AC 与测试。
- **Placeholder scan**：无 TBD/TODO；每 step 含具体代码或命令。
- **Type consistency**：`User`/`Session`/`UserProfile`/`AdminUserView`/`Role` 在 Task 4 定义、Task 6/7/8/9/10/12/13/14 一致使用；`toUserProfile` 在 Task 6 export、Task 8/9/12/13 import；`AuthedContext` 在 Task 10 定义、Task 11/12/13/14 使用；`requireUser`/`requireRole` helper 在 Task 10 定义、Task 12/13/14 使用；`hashPassword`/`verifyPassword`/`generateSessionId` 在 Task 2 定义、Task 5/7/8/9 使用。
- **未覆盖项**：Task 9 `UserBizService.adminResetPassword` 的密码长度校验用 `passwordTooWeak()`（已在 Task 9 Step 2 明确修正）；Task 12 `AuthController.register` 的密码长度校验依赖 `AuthService.register` 抛 `passwordTooWeak()`（已在 Task 12 Step 2 注释说明）。

## Execution Handoff

Plan saved to `docs/superpowers/plans/2026-07-23-003-user-identity-backend.md`. Two execution options:

**1. Subagent-Driven (recommended)** — 每个 task 派发独立 subagent，task 间两阶段 review，快速迭代。

**2. Inline Execution** — 在当前会话用 executing-plans 批量执行，checkpoint 处暂停 review。

Which approach?
