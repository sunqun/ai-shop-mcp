# ai-shop-mcp 项目说明

## 项目背景

`ai-shop-mcp` 是一个 MCP Server，把 AI 商城（`ai-shop`）的结构化 HTTP API 封装成 `shop_*` 工具，供 Cursor / Trae 等 Agent 通过 SSE 协议调用，完成「OAuth 授权 → 搜索 → 加购 → 报价 → 下单」购物闭环。

本项目只做协议封装与 HTTP 调用，不实现任何业务规则：价格、优惠资格、库存分配、任务状态迁移等一律以商城服务端为准，MCP 侧不复制业务逻辑。

## 技术栈

- Node.js 22、TypeScript
- `@modelcontextprotocol/sdk`（MCP Server + SSE transport）
- Express 5（HTTP/SSE 骨架与 OAuth 回调）
- axios（商城 HTTP 调用）、zod（工具入参校验）、dotenv（环境配置）
- 测试：Node 内置 test runner（`node --test`），tsx 运行 TS

## 目录结构

```
ai-shop-mcp/
├── distribution/          # 分发包：SKILL.md + mcp.json 配置模板
├── .trae/skills/          # 本地 skill（shop-shopping / requirements-discussion）
├── memory/                # 持久记忆（决策记录 + MEMORY.md 索引）
├── src/
│   ├── config.ts          # SHOP_BASE_URL、/api/v1 前缀、OAuth client 配置与 scope
│   ├── index.ts           # 入口：加载 dotenv、校验 OAuth 配置、启动 HTTP 服务
│   ├── server.ts          # SSE 多会话 + 工具注册 + OAuth 回调 + 端口
│   ├── shop-service.ts    # 商城 HTTP API 封装（Bearer token + UTF-8）
│   ├── oauth-client.ts    # 授权 URL、PKCE、换码与刷新
│   ├── user-config.ts     # 按 sessionId 存 OAuth token 与待授权状态（内存）
│   ├── request-context.ts # AsyncLocalStorage 透传 sessionId
│   └── tools/             # 各 shop_* 工具（含 context.ts / error.ts 辅助）
└── tests/                 # 测试
```

## 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `SHOP_BASE_URL` | 商城地址 | `http://localhost:3000` |
| `SHOP_CLIENT_ID` | OAuth 实例 `client_id`（必填） | - |
| `SHOP_CLIENT_SECRET` | OAuth 实例 `client_secret`（必填） | - |
| `SHOP_REDIRECT_URI` | 授权回调地址 | `http://localhost:8079/oauth/callback` |
| `PORT` | MCP 服务端口 | `8079` |

授权 scope 固定为 `catalog:read reviews:read cart:write order:create payment_link:create`。

## 核心约束

### 身份与授权（OAuth）

- 外部访问统一走 OAuth Bearer access_token，不使用浏览器 Cookie 或旧 `x-mcp-auth-token` 共享凭证。
- 实例凭证 `SHOP_CLIENT_ID` / `SHOP_CLIENT_SECRET` 由环境变量注入，缺失启动即报错（fail-closed）；`SHOP_REDIRECT_URI` 必须 HTTPS（本地开发可用 localhost）。
- `shop_login` 只发起授权并返回授权链接，不能代为开启商城的「AI 自助下单」业务授权（`is_authorized`）。下单返回 `AUTHORIZATION_REQUIRED` 时，需引导用户去商城页面手动开启。

### 会话与 token 生命周期

- 每个 SSE 连接对应一个 sessionId，token 与待授权状态按 sessionId 隔离，存内存 `ServerConfigManager`（重启即失效，不持久化）。
- 会话关闭后禁止写入凭证；刷新以原凭证对象为版本快照，授权变更或会话关闭时终止操作，不使用旧 token。
- 刷新走 single-flight，按会话与凭证版本隔离；每个会话仅保留一个待授权请求，10 分钟 TTL，断线重连需重新授权。

### 不复制业务逻辑

- `shop_*` 工具只做「参数校验 + 调用商城 HTTP API + 返回结果」，价格、库存、状态机、优惠资格均由商城服务端决定。
- 工具入参用 zod 校验，商城服务端仍是最终校验方；MCP 侧校验只改善体验，不替代服务端校验。

## 代码实现

用最少的代码解决问题，不写「以后可能用得上」的东西：

- 优先采用满足需求与强制边界的最简单实现；不因假想复用抽象一次性代码。
- 不加没要求的功能；已被类型或内部不变量排除的情况，不写错误处理。
- 外部输入和外部调用失败仍需处理；服务端返回的错误码应保留并透传，不吞掉。
- 修改已有代码时沿用现有风格，不顺手「改进」无关代码；因本次修改而失效的 import、变量、函数要删除。
