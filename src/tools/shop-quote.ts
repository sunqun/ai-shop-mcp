import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getValidAccessToken } from "./context";
import { toolErrorResult } from "./error";

export const initShopQuoteTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_quote",
    "基于 cartVersion 生成购物车报价，返回 quoteId（下单必须使用）。",
    {
      cartVersion: z
        .number()
        .int()
        .positive()
        .describe("shop_add_to_cart 返回的 cartVersion"),
    },
    async ({ cartVersion }) => {
      try {
        const data = await service.quoteCart(cartVersion, await getValidAccessToken(configManager));
        return {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        };
      } catch (error) {
        return toolErrorResult("报价失败", error);
      }
    },
  );
};
