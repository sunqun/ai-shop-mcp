# AI 商城 MCP + 购物 Skill 分发包

这个目录用来把「AI 商城购物」能力分发给别人：别人拿到后，配置好 MCP + 安装 skill，就能用自然语言完成购物。

## 目录说明

- `SKILL.md`：购物 skill，负责在用户表达购买意图时，按顺序调用 `shop_*` 工具。
- `mcp.json`：Trae/Cursor 的 MCP Server 配置模板，需要替换成真实域名和账号。

## 使用

在对话里说：

- 「帮我买一个蓝牙耳机」

agent 会触发 `shop-shopping` skill，自动调用 `shop_login → shop_search → shop_add_to_cart → shop_quote → shop_submit_order`。


