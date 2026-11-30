# 决策记录：读写权限划分与来源隔离

## 标题

读写权限划分与来源隔离

## 日期

2026-11-28

## 背景

需要区分 WEB 与 AI 两种来源，防止 AI 越权操作；交易类操作为写、商品查询与评论为读，两者权限边界不同。

## 决定

**来源隔离**
- 购物车以 `source: "WEB" | "AI"` 区分来源，下单校验来源一致（`CART_SOURCE_MISMATCH`）。

**归属校验**
- 购物车查询强制带 `userid`，不匹配返回 `CART_OWNER_MISMATCH`。

**读写边界**
- 交易类工具（reconcile / quote / submit_order / create_payment_link）要求已登录 `userid`。
- 商品查询与评论读取为公开读，无需登录。
- MCP 工具按命名空间分为 `catalog.*`（读）与 `commerce.*`（写）。

**现状说明**
- 目前没有显式的 read/write scope 划分：工具在注册层平铺，未按角色区隔「只读连接」与「可下单连接」。

## 否掉的方案

1. 细粒度 read/write scope（只读/可写工具集、按角色隔离）—— 尚未实现，作为后续迭代方向。

---

## 标题

读写权限划分与来源隔离（OAuth scope）

## 日期

2026-11-30

## 版本号

v2

## 背景

上方 v1 记录「尚未实现显式 read/write scope」。当前已通过 OAuth 五类 scope 落地读写划分，本版更新现状。

## 决定

**OAuth scope 读写划分**
- 读：`catalog:read`、`reviews:read`；写：`cart:write`、`order:create`、`payment_link:create`。
- scope 大小写敏感、按集合比较；请求 scope 不得超出客户端 `allowed_scopes`，refresh 不得扩大原授权 scope。
- OAuth 资源访问须同时通过 scope 与资源所有权校验。

**来源隔离与归属校验（沿用 v1）**
- 购物车 `source: "WEB" | "AI"`，下单校验来源一致（`CART_SOURCE_MISMATCH`）；购物车查询强制带 `userid` 校验归属（`CART_OWNER_MISMATCH`）。

## 否掉的方案

1. 维持「无显式 read/write scope、工具平铺注册」的现状 —— 已按 OAuth scope 划分读写权限。

## 变更点

- 引入 OAuth 五类 scope，明确读（`catalog:read` / `reviews:read`）与写（`cart:write` / `order:create` / `payment_link:create`）边界。
