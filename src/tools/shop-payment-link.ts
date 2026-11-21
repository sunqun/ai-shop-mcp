import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getCookie } from "./context";

export const initShopPaymentLinkTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_create_payment_link",
    "为指定商品 + 数量生成单商品支付短链。",
    {
      productId: z.string().describe("商品 ID"),
      quantity: z.number().int().positive().describe("购买数量"),
    },
    async ({ productId, quantity }) => {
      try {
        const data = await service.createPaymentLink(
          productId,
          quantity,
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
              text: `生成支付短链失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
