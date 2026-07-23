# 003 用户身份 - 设计稿

> 范围：完整身份模块（底座 + 个人中心 + 管理员用户管理 + 密码重置）
> 仅后端块；前端登录/注册/个人中心页另起 003b 或合进后续前端块
> 关联：Project_A 首块数据地基之后的身份底座；004/006/007/008 所有写操作依赖本 spec 的鉴权中间件

## 一、关键决策（brainstorming 共识）

1. **范围**：完整身份模块（底座 + 个人中心 + 管理员用户管理 + 密码重置）
2. **鉴权机制**：httpOnly cookie + 有状态 session（前端不接触 token，浏览器自动携带，与 Next.js 同源代理天然契合）
3. **前端范围**：仅后端块（前端 UI 留待后续块）
4. **密码哈希**：`crypto.scrypt`（Node 内置、零 native 依赖，沿用 002 不引 native 的原则）
5. **session 存储**：SQLite `sessions` 表（与 002 同库、同 `DatabaseSync` 架构、重启不丢、可主动登出）
6. **注册字段**：`username + password`（无邮箱、无激活、无邮箱重置）
7. **密码重置**：管理员直接设新密码 + 本人改密（旧密码验证）
8. **seed 演示账号**：1 admin + 3 user（admin/admin12345、alice/alice12345、bob/bob12345、carol/carol12345）

## 二、架构与分层

沿用 002 既定四层架构 + IoC/DI 风格。

### Entity 层（`backend/src/entity/`）

- **`user.service.ts`**：`users` 表 CRUD
  - `findById(id)`、`findByUsername(username)`
  - `listWithFilters({ page, pageSize, role?, isActive? })`（管理员后台分页）
  - `create({ username, passwordHash, role, nickname })`
  - `updatePassword(id, newPasswordHash)`
  - `updateProfile(id, { nickname? })`
  - `updateRole(id, role)`、`setActive(id, isActive)`
- **`session.service.ts`**：`sessions` 表 CRUD
  - `create({ userId, expiresAt, ip?, userAgent? })` 返回 sid
  - `findBySid(sid)`（含 user join，一次返回 user 信息）
  - `deleteBySid(sid)`、`deleteByUserId(userId)`（管理员强制下线）
  - `deleteExpired()`（启动时清理）

### Service 层（`backend/src/service/`）

- **`auth.service.ts`**（业务核心）
  - `register(username, password, nickname?)`：校验 username 唯一/格式 → scrypt 哈希 → 写 user → 建 session → 返回 `{ user, sid }`
  - `login(username, password)`：查 user → verifyPassword → 检查 is_active → 建 session → 返回 `{ user, sid }`
  - `logout(sid)`：删 session（幂等）
  - `changePassword(userId, oldPassword, newPassword)`：验旧 → 写新（不撤销其他 session）
- **`user.service.ts`**（业务编排，管理员路径）
  - `listUsers({ page, pageSize, role?, isActive? })`
  - `getUser(id)`
  - `updateProfile(userId, { nickname? })`（本人改昵称）
  - `adminResetPassword(targetId, newPassword, operatorId)`：写新密码 hash，更新 `updated_at`
  - `setRole(targetId, role, operatorId)`、`setActive(targetId, isActive, operatorId)`
  - `assertTargetExists(id)`、`assertNotSelf(targetId, operatorId)`（防锁死）

### Controller 层（`backend/src/controller/`）

- **`auth.controller.ts`**
  - `POST /api/auth/register`（公开）
  - `POST /api/auth/login`（公开）
  - `POST /api/auth/logout`（公开，幂等）
  - `GET /api/auth/me`（需登录）
- **`me.controller.ts`**
  - `PATCH /api/me/password`（需登录）
  - `PATCH /api/me/profile`（需登录）
- **`admin.user.controller.ts`**
  - `GET /api/admin/users`（需 admin）
  - `GET /api/admin/users/{id}`（需 admin）
  - `PATCH /api/admin/users/{id}`（需 admin）
  - `POST /api/admin/users/{id}/password`（需 admin）

### Middleware 层（`backend/src/middleware/`）

- **`auth.middleware.ts`**（新增）
  - 读 cookie `sid` → 查 session 表 → 注入 `ctx.user = { id, username, role, nickname, isActive }`
  - 未登录或 session 不存在/过期 → `ctx.user = null`（不抛错，仅鉴权）
  - 授权在各 Controller 用 `requireUser(ctx)` / `requireRole(ctx, 'admin')` helper 显式检查，抛 `AppError(401, 'UNAUTHORIZED', ...)` 或 `AppError(403, 'FORBIDDEN', ...)`
- **复用 002 `RequestContextMiddleware`**：envelope + requestId 不变
- 注册顺序：`app.useMiddleware([RequestContextMiddleware, AuthMiddleware])`（requestId 先生成再鉴权）

### Utils

- **`password.ts`**（新增）
  - `hashPassword(plain: string): string`：`crypto.scryptSync(plain, salt, 64)`，输出 `scrypt$<saltBase64>$<hashBase64>` 格式
  - `verifyPassword(plain: string, stored: string): boolean`：解析 salt，重新 hash 比对
  - `generateSessionId(): string`：`crypto.randomBytes(32).toString('base64url')`（43 字符，256 bit 熵）
  - scrypt 参数：`N=16384, r=8, p=1`（OWASP 推荐基线，单次哈希约 50-100ms）
- **复用 002 `http-error.ts`** 的 `AppError` + `ERROR_CODES`，新增错误码：
  - `UNAUTHORIZED`（401，未登录）
  - `FORBIDDEN`（403，无权限）
  - `USERNAME_TAKEN`（409，用户名已存在）
  - `INVALID_CREDENTIALS`（401，用户名/密码错、统一不泄露）
  - `USER_NOT_FOUND`（404，目标用户不存在）
  - `USER_INACTIVE`（403，封禁用户登录）
  - `PASSWORD_TOO_WEAK`（400，密码长度不足）
  - `SELF_ROLE_CHANGE_FORBIDDEN`（403，管理员改自己角色）

### 配置

`backend/src/config/config.default.ts` 新增：

```ts
auth: {
  sessionTtlSeconds: 7 * 24 * 3600,  // 7 天固定 TTL
  cookieName: 'sid',
  cookieOpts: {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 3600,
  },
  scrypt: { N: 16384, r: 8, p: 1, keylen: 64 },
}
```

## 三、数据模型

沿用 002 `DatabaseSync` + 手写 SQL（不引入 TypeORM，与 002 一致）。新增 2 张表，建在 `bootstrap.js` 启动时 `CREATE TABLE IF NOT EXISTS`。

### users 表

```sql
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,              -- 3-32 字符，正则 ^[a-zA-Z0-9_]+$
  password_hash TEXT NOT NULL,                -- scrypt$salt$hash 格式
  role TEXT NOT NULL DEFAULT 'user',          -- 'user' | 'admin'
  nickname TEXT NOT NULL,                     -- 缺省时取 username
  is_active INTEGER NOT NULL DEFAULT 1,        -- 0=封禁, 1=正常
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active);
```

### sessions 表

```sql
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,                        -- 43 字符 base64url
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  ip TEXT,                                     -- 创建时来源 IP（审计）
  user_agent TEXT                              -- 简单 UA 记录
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
```

### seed 规则

- 首次启动 users + sessions 表均空时插入 4 个用户（admin + alice + bob + carol）
- 密码全部用 scrypt 哈希存储（不用明文）
- 与 002 seed (tournaments/teams/matches) 互不依赖，可独立触发
- sessions 表启动时清理过期：`DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP`

### OpenAPI 契约演进

`contracts/openapi.yaml` 新增：

- `components/schemas/User`：基础用户（id/username/role/nickname/createdAt）
- `components/schemas/UserProfile`：脱敏，无 password_hash（id/username/role/nickname/isActive/createdAt）
- `components/schemas/AdminUserView`：含 role/is_active（id/username/role/nickname/isActive/createdAt/updatedAt）
- `components/schemas/AuthRegisterInput`（username/password/nickname?）
- `components/schemas/AuthLoginInput`（username/password）
- `components/schemas/ChangePasswordInput`（oldPassword/newPassword）
- `components/schemas/AdminUpdateUserInput`（role?/isActive?/nickname?）
- `components/schemas/AdminResetPasswordInput`（newPassword）
- `components/securitySchemes/cookieAuth`：`type: apiKey, in: cookie, name: sid`

002 既有的 5 个公开端点（`/api/tournaments*`、`/api/teams/*`、`/api/matches*`）**保持公开**（游客可读，AGENTS.md 硬约束）。003 新增的需登录端点标记 `security: [{ cookieAuth: [] }]`。

### 响应信封

沿用 002 的 `{ data: T }` 成功结构 + `{ error: { code, message, requestId? } }` 错误结构。新增状态码：401 未登录、403 无权限、409 用户名冲突。

## 四、API 端点与业务规则

### 公开端点（无需鉴权）

| 方法   | 路径                 | 说明                                           | 成功响应                                                   |
| ------ | -------------------- | ---------------------------------------------- | ---------------------------------------------------------- |
| `POST` | `/api/auth/register` | 注册：body `{ username, password, nickname? }` | `201` `{ data: UserProfile }` + Set-Cookie sid（自动登录） |
| `POST` | `/api/auth/login`    | 登录：body `{ username, password }`            | `200` `{ data: UserProfile }` + Set-Cookie sid             |
| `POST` | `/api/auth/logout`   | 登出（删除 session）                           | `204` 无 body + Set-Cookie 过期                            |

**业务规则**：

- **BR-A1**：username 3-32 字符、正则 `^[a-zA-Z0-9_]+$`、唯一；格式/长度违反返回 400 `INVALID_QUERY`；用户名已存在返回 409 `USERNAME_TAKEN`
- **BR-A2**：password 8-128 字符；长度不足返回 400 `PASSWORD_TOO_WEAK`
- **BR-A3**：登录时用户不存在或密码错，统一返回 401 `INVALID_CREDENTIALS`（不泄露用户是否存在）
- **BR-A4**：register/login 成功后自动签发 session，无需再调 login
- **BR-A5**：logout 即使 sid 不存在或已过期也返回 204（幂等）
- **BR-A6**：封禁用户（`is_active=0`）登录返回 403 `USER_INACTIVE`（与"未认证"区分）；已登录用户被停用后，下次请求中间件查 `is_active=0` → `ctx.user = null` → 调需鉴权接口返回 401 `UNAUTHORIZED`

### 注册用户端点（需登录）

| 方法    | 路径               | 说明                                        | 成功响应                      |
| ------- | ------------------ | ------------------------------------------- | ----------------------------- |
| `GET`   | `/api/auth/me`     | 当前会话用户                                | `200` `{ data: UserProfile }` |
| `PATCH` | `/api/me/password` | 改密码：body `{ oldPassword, newPassword }` | `200` `{ data: UserProfile }` |
| `PATCH` | `/api/me/profile`  | 改昵称：body `{ nickname }`                 | `200` `{ data: UserProfile }` |

**业务规则**：

- **BR-M1**：未登录调上述接口返回 401 `UNAUTHORIZED`
- **BR-M2**：`oldPassword` 不匹配返回 401 `INVALID_CREDENTIALS`
- **BR-M3**：改密码成功后**不撤销其他 session**（用户其他设备保持登录）— 简化设计；如要撤销可后续追加

### 管理员端点（需 admin 角色）

| 方法    | 路径                             | 说明                                                            | 成功响应                                      |
| ------- | -------------------------------- | --------------------------------------------------------------- | --------------------------------------------- |
| `GET`   | `/api/admin/users`               | 列表：`?page&pageSize&role?&active?`                            | `200` `{ data: AdminUserView[], pagination }` |
| `GET`   | `/api/admin/users/{id}`          | 单个用户                                                        | `200` `{ data: AdminUserView }`               |
| `PATCH` | `/api/admin/users/{id}`          | 改 role/active/nickname：body `{ role?, isActive?, nickname? }` | `200` `{ data: AdminUserView }`               |
| `POST`  | `/api/admin/users/{id}/password` | 重置密码：body `{ newPassword }`                                | `200` `{ data: UserProfile }`                 |

**业务规则**：

- **BR-Ad1**：非 admin 角色调上述接口返回 403 `FORBIDDEN`
- **BR-Ad2**：目标用户不存在返回 404 `USER_NOT_FOUND`
- **BR-Ad3**：管理员不能改自己的 role（防锁死）— 返回 403 `SELF_ROLE_CHANGE_FORBIDDEN`；改自己 isActive 也不允许（防止自封禁）；改自己 nickname 允许
- **BR-Ad4**：管理员重置用户密码后**不撤销该用户 session**（简化；如要强制下线可后续追加 `revokeSessions` 字段）
- **BR-Ad5**：管理员停用用户（`is_active=0`）后，该用户所有现存 session 立即失效（中间件每次查 `is_active`）
- **BR-Ad6**：操作留痕：`users.updated_at` 自动更新；不单独建 audit log 表（教学简化）

### 路径命名说明

- `/api/auth/*`：身份相关动作（register/login/logout/me 的会话状态读取）
- `/api/me/*`：当前用户个人数据修改
- `/api/admin/users/*`：管理员对其他用户的管理

`GET /api/auth/me` 放 `auth` 而非 `me`：me 是"读当前会话用户"，本质是 auth 的会话查询；个人数据修改才单独 `me` 路径。

## 五、测试策略

沿用 002 的 **spawn 真实后端（`node bootstrap.js`）+ fetch HTTP 契约测试** 模式（`backend/test/*.test.mts`，`node --test`）。

### `auth.api.test.mts`（覆盖 BR-A1..A6、BR-M1..M3）

- **AC-A1**：注册成功 → 201 + Set-Cookie sid + body.user 无 password_hash；二次登录同账号密码也 200
- **AC-A2**：注册用户名重复 → 409 `USERNAME_TAKEN`
- **AC-A3**：注册用户名非法（含特殊字符/长度越界）→ 400 `INVALID_QUERY`
- **AC-A4**：密码短于 8 → 400 `PASSWORD_TOO_WEAK`
- **AC-A5**：登录密码错 → 401 `INVALID_CREDENTIALS`；不存在用户同错码（不泄露）
- **AC-A6**：登录成功后 `GET /api/auth/me` 带 cookie 返回 200 + 当前用户；不带 cookie 返回 401 `UNAUTHORIZED`
- **AC-A7**：logout 后 cookie 失效，`GET /api/auth/me` 返回 401
- **AC-A8**：封禁用户 `is_active=0` 登录 → 403 `USER_INACTIVE`
- **AC-A9**：`PATCH /api/me/password` 旧密码错 → 401；成功后旧密码登录失败、新密码登录成功
- **AC-A10**：`PATCH /api/me/profile` 改 nickname 成功

### `admin.user.api.test.mts`（覆盖 BR-Ad1..6）

- **AC-Ad1**：非 admin 调 `/api/admin/users` → 403 `FORBIDDEN`
- **AC-Ad2**：未登录调 `/api/admin/users` → 401 `UNAUTHORIZED`
- **AC-Ad3**：admin 列表分页、过滤 role/active 正确
- **AC-Ad4**：admin 改其他用户 role 成功；改自己 role → 403 `SELF_ROLE_CHANGE_FORBIDDEN`
- **AC-Ad5**：admin 重置其他用户密码后，该用户可用新密码登录
- **AC-Ad6**：admin 停用用户 → 该用户当前 session 失效（带旧 cookie 调 `/api/auth/me` 返回 401/403）
- **AC-Ad7**：admin 操作的目标用户不存在 → 404 `USER_NOT_FOUND`

### `seed.idempotent.test.mts` 增量

seed 幂等性测试新增 users 表检查（首次启动 4 个用户，二次启动数量不变）。

### `password.util.test.mts`

单元测试 `hashPassword`/`verifyPassword`/`generateSessionId`（纯函数，不需要起后端）。

## 六、安全约束

- **CSRF**：cookie `SameSite=Lax` 默认；写操作（POST/PATCH/DELETE）天然受 SameSite=Lax 保护（跨站表单 POST 不带 cookie）；如需更严可在 002 envelope middleware 加 `Origin`/`Referer` 检查 — **标为 follow-up，不阻塞 003**
- **密码强度**：仅长度 8-128（教学简化）；不强制复杂度（避免误伤演示账号 `admin12345` 等）
- **限流**：登录/注册接口建议加 IP 限流（如 5 次/分钟），但**标为 follow-up**（教学简化先不做，依赖业务校验 + scrypt 慢哈希天然限速）
- **scrypt 参数**：`N=16384, r=8, p=1`（OWASP 推荐基线）；每次哈希约 50-100ms，提供基础暴力破解防护
- **session id**：`crypto.randomBytes(32).toString('base64url')`（43 字符，256 bit 熵，不可预测）
- **cookie 安全**：生产环境 `secure: true`（仅 HTTPS），开发环境 `secure: false`（localhost）；通过 `NODE_ENV` 控制
- **日志脱敏**：never log `password_hash`、`password`；登录失败日志只记 username + IP，不记密码
- **password_hash 不外泄**：所有 `UserProfile` 序列化都 strip `password_hash`；admin 列表返回 `AdminUserView` 也不含 `password_hash`

## 七、与 002 现有架构的衔接

- **不改动 002 任何代码**：`RequestContextMiddleware` 继续生效，003 的 `AuthMiddleware` 在它之后注册（`app.useMiddleware([RequestContextMiddleware, AuthMiddleware])`），顺序保证 requestId 先生成再鉴权
- **统一错误信封**：003 抛 `AppError`（含 status/code/message），被 `RequestContextMiddleware` 自动转成 `{ error: { code, message, requestId } }`
- **build 流程**：`backend/package.json` 的 `test` 脚本 `npm run build && node --test test/*.test.mts` 自动覆盖 003 新测试文件（glob `*.test.mts`）
- **seed 流程**：`bootstrap.js` 在 002 `seedTournaments/Teams/Matches` 之后加 `seedUsers`，条件同 002（三表均空 → seed；users 表空 → seed users；不与 002 seed 互相依赖）
- **`.env.example`**：新增 `SESSION_TTL_SECONDS`、`COOKIE_SECURE`、`SCRYPT_N` 等环境变量说明（003b 容器化时统一）

## 八、003 不做的事（明确边界）

- 前端 UI（登录/注册/个人中心页）— 留待 003b 或后续前端块
- 邮箱字段、邮箱激活、邮箱密码重置 — 完全不做（注册仅 username+password）
- OAuth 第三方登录 — 不做
- 双因素认证（2FA）— 不做
- 独立 audit log 表 — 不做（用 `users.updated_at` + 业务日志）
- CSRF Origin 检查、登录限流 — 标 follow-up，不阻塞 003
- Token 刷新机制 — 不需要（session 方案无需 refresh token）
- session 滑动续期 — 不做（固定 7 天 TTL，到期重新登录；简化设计）

## 九、实现计划预估

由于范围较大，writing-plans 阶段建议拆 **2 个轮次**：

- **003a**：底座 + 公开 API（users/sessions 表 + middleware + auth.controller + register/login/logout/me + seed + 密码工具 + 基础测试）— 约 12-15 个任务
- **003b**：管理员 API + 个人中心修改 + 完整测试 + spec 更新 — 约 8-10 个任务

或者一轮 18-22 个任务（如果节奏跟得上 002 前端 26 任务的强度）。

## 十、AC 总览（spec 验收映射预备）

003 spec 的 AC 将在 writing-plans 阶段细化为可观察、可验证的形式，对应上述 BR-A1..A6、BR-M1..M3、BR-Ad1..6 共 15 条业务规则 + seed 幂等 + 密码工具单测 = 约 18 条 AC，每条对应一个或多个 `node --test` 用例。
