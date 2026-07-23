# 003：用户身份

> 状态：已验收（后端 40/40 测试通过；前端 UI 待后续块）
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
| AC-01 | API / Contract Test | `npm run test --workspace backend`，注册成功断言       | 通过        |
| AC-02 | API / Contract Test | 重复注册断言 409 `USERNAME_TAKEN`                      | 通过        |
| AC-03 | API / Contract Test | 非法用户名/密码断言 400                                | 通过        |
| AC-04 | API / Contract Test | 正确/错误登录断言 200/401                              | 通过        |
| AC-05 | API / Contract Test | 带/不带 cookie 调 `/api/auth/me` 断言 200/401          | 通过        |
| AC-06 | API / Contract Test | logout 后 cookie 失效断言                              | 通过        |
| AC-07 | API / Contract Test | 未登录调 `/api/me/*` 断言 401                          | 通过        |
| AC-08 | API / Contract Test | 旧密码错断言 401；成功后旧密码登录失败、新密码登录成功 | 通过        |
| AC-09 | API / Contract Test | 改 nickname 断言 200 + 更新                            | 通过        |
| AC-10 | API / Contract Test | 未登录 401 + 非 admin 403                              | 通过        |
| AC-11 | API / Contract Test | admin 列表断言分页 + 字段                              | 通过        |
| AC-12 | API / Contract Test | role/active 过滤断言                                   | 通过        |
| AC-13 | API / Contract Test | 改他人 role 200 + 改自己 role 403                      | 通过        |
| AC-14 | API / Contract Test | 重置密码后新密码可登录                                 | 通过        |
| AC-15 | API / Contract Test | 停用用户后旧 session 失效                              | 通过        |
| AC-16 | Service Test        | 二次启动 users 数量不变                                | 通过        |
| AC-17 | Unit Test           | `password.util.test.mts` 三函数断言                    | 通过        |
| AC-18 | Contract Check      | `contracts/openapi.yaml` 含 cookieAuth + 9 端点        | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-07-23-003-user-identity-backend.md`。全部 20 个任务完成；提交区间 `45b1df6..c462828`（dev 分支）。
- `npm run check`：通过（lint + test + build）；backend 40/40、frontend 21 文件 / 46 用例、build 全绿。
- 人工验收：不适用（仅后端，无 UI）。
- 已知限制：CSRF Origin 检查、登录限流、session 滑动续期、独立 audit 表、邮箱字段均为 follow-up 或明确不做。
