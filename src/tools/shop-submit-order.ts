import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getCookie } from "./context";

export const initShopSubmitOrderTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_submit_order",
    "按 cartVersion + quoteId 提交订单，返回 orderGroupId。",
    {
      cartVersion: z
        .number()
        .int()
        .positive()
        .describe("shop_add_to_cart 返回的 cartVersion"),
      quoteId: z.string().describe("shop_quote 返回的 quoteId"),
      idempotencyKey: z
        .string()
        .describe("下单幂等键，同一轮运行需唯一，重复会被拒绝"),
    },
    async ({ cartVersion, quoteId, idempotencyKey }) => {
      try {
        const data = await service.submitOrder(
          cartVersion,
          quoteId,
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
              text: `下单失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
