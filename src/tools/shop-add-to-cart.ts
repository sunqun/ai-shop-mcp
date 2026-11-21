import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getCookie } from "./context";

export const initShopAddToCartTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_add_to_cart",
    "把商品加入 AI 购物车并锁定库存，返回 cartVersion（后续报价/下单必须原样使用）。",
    {
      items: z
        .array(
          z.object({
            id: z.string().describe("商品 ID"),
            quantity: z.number().int().positive().describe("购买数量"),
          }),
        )
        .describe("要加入购物车的商品列表"),
      idempotencyKey: z
        .string()
        .describe("幂等键，同一轮运行需唯一，重复会被拒绝"),
    },
    async ({ items, idempotencyKey }) => {
      try {
        const data = await service.reconcileCart(
          items,
          idempotencyKey,
          getCookie(configManager),
        );
        return {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `加购失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
