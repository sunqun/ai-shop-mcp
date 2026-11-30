# 决策记录：下单安全护栏

## 标题

下单安全护栏（任务确认、幂等防重放、审计）

## 日期

2026-11-28

## 背景

下单是最高风险操作，需要防止绕过前置步骤、重复提交，并保证事后可追溯。

## 决定

**购物任务确认机制**
- 任务报价禁止绕过任务直接下单（`assertNotTaskQuote`），需任务确认，返回 `TASK_CONFIRM_REQUIRED`。
- 任务报价不能转用于其他提交入口。

**幂等防重放**
- `idempotencyKey` 唯一，重复使用或内容不一致返回 `IDEMPOTENCY_KEY_REUSED`（409）。

**审计**
- 下单返回 `audit.provenance`（web / assistant）。
- 写入 `order_audit_events`，记录 `ORDER_CREATED` 事件及来源、用户、购物车、报价等细节。

## 否掉的方案

1. 允许绕过购物任务直接提交任务报价 —— 一律拒绝，必须经任务确认。
