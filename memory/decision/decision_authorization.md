# 决策记录：授权设计

## 标题

授权设计（会话鉴权、用户授权、服务端信任）

## 日期

2026-11-28

## 背景

商城有两类调用方：网页端（WEB）与外部 AI agent（MCP / 结构化 HTTP API）。AI agent 不可完全信任，因此身份与授权状态必须由服务端确认，不能依赖客户端声明。

## 决定

**会话鉴权（签名 Cookie）**
- 会话 Cookie `ai_shop_session` 为 HMAC-SHA256 签名，验证签名与过期时间；`httpOnly`、`sameSite=lax`、生产环境 `secure`（`lib/auth/auth-server.ts`）。
- 用户身份一律取自服务端会话。

**用户级授权：AI 自助下单授权（`users.is_authorized`）**
- 注册默认 `is_authorized = false`；登录可携带 `authorizationConsent: true` 一次性授权；注册后需补调 `POST /me/authorization { consent: true }`。
- 下单前强制校验 `is_authorized`，未授权返回 `AUTHORIZATION_REQUIRED`（403）。

**服务端间信任：MCP 凭证**
- `x-mcp-auth-token` 共享凭证，`timingSafeEqual` 常量时间比较；未配置 token 时一律拒绝。

**优惠资格核实（C 优惠，AI 下单 95 折）**
- `promotionCEligible` 只认「MCP 凭证已核实」或「绑定到当前用户的任务」，不接受客户端/模型声明。

## 否掉的方案

1. 信任请求体中的 `userid`、来源或授权状态 —— 一律以服务端会话为准。
2. 客户端声明享受 C 优惠 —— 只凭服务端凭证或任务绑定核实。
3. 未配置 `MCP_AUTH_TOKEN` 时降级放行 —— 一律拒绝。

---

## 标题

授权设计（数据库会话与 OAuth Bearer）

## 日期

2026-11-30

## 版本号

v2

## 背景

商城身份与外部 MCP 访问已从「HMAC 签名 Cookie + `x-mcp-auth-token` 共享凭证」迁移为「数据库会话 + OAuth Bearer access_token」。上方 v1 作为历史版本原样保留，本版记录当前实现。

## 决定

**服务端会话（数据库持久化）**
- `ai_shop_session` Cookie 只保存 32 字节安全随机数 base64url `sessionId`；数据库 `user_sessions` 存其 SHA-256 哈希、用户、过期时间与撤销状态。
- 每次读取按哈希校验记录存在、未过期、未撤销，任一不满足视为未登录；旧 HMAC Cookie 无兼容读取逻辑。

**外部 MCP 访问授权（OAuth）**
- 实例登记（`client_id` / `client_secret`，secret 仅存 SHA-256 哈希）、用户 scope 授权、授权码 + PKCE 换码、access/refresh token 轮换与撤销，详见商城 `decision_oauth.md`。
- 资源访问仅接受服务端记录类型为 ACCESS 的 Bearer token，并同时通过 scope 与资源所有权校验。

**AI 自助下单授权（`users.is_authorized`）**
- 仍由用户在商城界面显式操作；OAuth consent 不替代该同意，OAuth 客户端不得设置。

**优惠资格核实（C 优惠）**
- `promotionCEligible` 只认 `mcpAuthorized`（持有效 access_token、绑定已登记实例并具备相应 scope）或 `ownsTask`（绑定经核实的 shoppingTaskId），不接受客户端/模型声明；已移除 `x-mcp-auth-token` 共享凭证。

## 否掉的方案

1. 无状态 HMAC 签名 Cookie —— 改为数据库持久化随机 `sessionId`，支持服务端过期与撤销。
2. `x-mcp-auth-token` / `MCP_AUTH_TOKEN` 共享凭证 —— 改为 OAuth 实例登记 + 用户授权 + Bearer token。
3. 以「共享凭证已核实」作为 C 资格来源 —— 改为 OAuth `mcpAuthorized` 或任务绑定。

## 变更点

- 会话从 HMAC 签名 payload 改为数据库持久化随机 `sessionId`。
- 外部 MCP 信任从共享凭证改为 OAuth Bearer access_token。
- C 优惠资格来源从「MCP 凭证核实」更新为 `mcpAuthorized` 或 `ownsTask`。
