# AI 商城 MCP 接入指南

`ai-shop-mcp` 是一个 MCP Server，把 AI 商城的结构化 HTTP API 封装成 `shop_*` 工具，供 Cursor / Trae 等 Agent 通过 SSE 协议调用，完成「OAuth 授权 → 搜索 → 加购 → 报价 → 下单」购物闭环。

## 1. 前置条件

- 商城（`ai-shop`）已部署且可访问，`SHOP_BASE_URL` 指向其地址。
- 已在商城完成 MCP 实例登记（enrollment），拿到 `client_id` / `client_secret`，并把回调地址配置到实例。

## 2. 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `SHOP_BASE_URL` | 商城地址 | `http://localhost:3000` |
| `SHOP_CLIENT_ID` | OAuth 实例 `client_id`（必填，缺失启动报错） | - |
| `SHOP_CLIENT_SECRET` | OAuth 实例 `client_secret`（必填，缺失启动报错） | - |
| `SHOP_REDIRECT_URI` | 授权回调地址 | `http://localhost:8079/oauth/callback` |
| `PORT` | MCP 服务端口 | `8079` |

授权 scope 固定为 `catalog:read reviews:read cart:write order:create payment_link:create`。

## 3. 项目结构

```
ai-shop-mcp/
├── distribution/
│   ├── SKILL.md           # 购物 skill（触发并编排 shop_* 工具）
│   └── mcp.json           # Trae/Cursor MCP Server 配置模板
├── memory/                # 项目持久记忆（决策记录等）
├── src/
│   ├── config.ts          # SHOP_BASE_URL、/api/v1 前缀、OAuth client 配置与 scope
│   ├── index.ts           # 入口（加载 dotenv、校验 OAuth 配置并启动）
│   ├── server.ts          # SSE 多会话骨架 + 工具注册 + OAuth 回调 + 端口
│   ├── shop-service.ts    # 商城 HTTP API 封装（统一 Bearer Token 与 UTF-8）
│   ├── oauth-client.ts    # 授权 URL 构造、PKCE、换码与刷新
│   ├── user-config.ts     # 按 sessionId 存 OAuth token 与待授权状态
│   ├── request-context.ts # AsyncLocalStorage 透传 sessionId
│   └── tools/
│       ├── context.ts     # 读取/刷新 access_token（single-flight）
│       ├── error.ts       # 统一工具错误返回
│       ├── shop-login.ts
│       ├── shop-search.ts
│       ├── shop-add-to-cart.ts
│       ├── shop-quote.ts
│       ├── shop-submit-order.ts
│       ├── shop-payment-link.ts
│       └── shop-reviews.ts
└── tests/
    └── auth-lifecycle.test.cjs
```

## 4. 安装与启动

```powershell
npm install
npm run dev
```

启动后监听 `http://localhost:8079`，健康检查 `GET /health`。OAuth 配置缺失或回调地址不合规会在启动时报错（fail-closed）。

## 5. OAuth 授权

首次使用或权限不足时，`shop_login` 返回一个授权链接，需要用户在浏览器打开完成商城登录（或注册）并确认授权：

1. Agent 调用 `shop_login`，得到授权链接。
2. 用户浏览器打开链接，完成登录（或注册）并确认授权。
3. 浏览器回调 `/oauth/callback`，MCP 自动换取并保存 access_token / refresh_token。
4. 授权完成后继续购物；access_token 过期时 MCP 自动用 refresh_token 刷新。

> `shop_login` 只发起 OAuth 授权，不能代为开启商城的「AI 自助下单」业务授权（`is_authorized`）。下单若返回 `AUTHORIZATION_REQUIRED`，需用户去商城页面手动开启后再下单。

## 6. 购物流程

用户在对话中表达购物意图（如「给我买咖啡」）时，`shop-shopping` skill 被激活，LLM 按以下顺序调用 `shop_*` 工具：

1. `shop_login`：发起 OAuth 授权（见上）。
2. `shop_search`：自然语言搜索商品，选一个 `stock > 0` 的商品，记下 `id`。
3. `shop_add_to_cart`：传 `items: [{ id, quantity }]` 与唯一 `idempotencyKey`，取 `cartVersion`。
4. `shop_quote`：传 `cartVersion`，取 `quoteId`。
5. `shop_submit_order`：传 `cartVersion` + `quoteId` + 新的 `idempotencyKey`，返回 `orderGroupId` 即成功。

## 7. 工具清单

| 工具 | 商城接口 | 返回值 |
| --- | --- | --- |
| `shop_login` | `/oauth/authorize`（跳转） | 授权链接 |
| `shop_search` | `POST /assistant/search` | 商品列表 |
| `shop_add_to_cart` | `POST /assistant/cart/reconcile` | cartVersion |
| `shop_quote` | `POST /assistant/cart/quote` | quoteId |
| `shop_submit_order` | `POST /assistant/order` | orderGroupId |
| `shop_create_payment_link` | `POST /assistant/payment-links` | 支付短链 |
| `shop_read_reviews` | `GET /products/reviews` | 评论分页 |

## 8. 关键注意

- `cartVersion`、`quoteId` 必须原样沿链路传递，缺一或过期会报 `CART_CHANGED` / `QUOTE_EXPIRED`。
- 每次 `idempotencyKey` 必须唯一，重复会被拒绝（409 `IDEMPOTENCY_KEY_REUSED`）。
- 中文搜索由 MCP 服务端按 UTF-8 处理，无需额外编码。
- `shop_submit_order` 需要用户已在商城开启「AI 自助下单」授权，否则返回 `AUTHORIZATION_REQUIRED`（MCP 无法代为授权）。
