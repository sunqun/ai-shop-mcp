# 决策记录：查询条件限制

## 标题

查询条件限制

## 日期

2026-11-28

## 背景

AI agent 会传入任意参数，需在服务端强制校验，防止注入、越权访问或刷接口。

## 决定

**MCP 层参数校验（`lib/mcp/commerce-server.ts`、`catalog-server.ts`、`payment-link-server.ts`）**
- 工具名白名单：只接受已注册工具，其余视为 `MCP_TOOL_NOT_FOUND`。
- 幂等键 `idempotencyKey`：格式 `^[A-Za-z0-9._:-]{1,128}$`。
- 购物车版本 `cartVersion`：必须为 `>= 1` 的安全整数。
- 加购 `items`：数组最多 100 项，`id` 限 `^[A-Za-z0-9._-]{1,100}$`，`quantity` 为 1~2147483647 整数。
- `userid`、`quoteId`：必须是合法 UUID。
- 支付短链 `quantity` 限 1~99，`productId` 限格式。
- 商品查询/评论 `pageSize` 限 1~100；评论 `productId` 长度 ≤100，`cursor` 长度 ≤1500。

**HTTP 层限制（`app/api/v1/assistant/search/route.ts`）**
- `pageSize` 上限 100；`cursor` 长度 <500；`sessionId` 长度 <200。
- 页面只能调整返回条数，不能传入排序字段、权重或数据库条件。

**搜索约束（`lib/intent/search-constraints.ts`）**
- 数值条件只接受 `gte` / `lte` / `eq`，值必须为有限非负数，最多 12 条。
- `attribute` 长度 ≤80、`unit` ≤20、`evidence` ≤1000。
- 检测否定/排除语义，有歧义转为待确认。

## 否掉的方案

1. 暴露 SQL、排序字段或内部推荐权重等参数 —— 只暴露业务工具。
2. （尚未实现）频率限制、金额封顶等更高强度限制。
