import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getCookie } from "./context";

export const initShopReviewsTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_read_reviews",
    "分页读取商品的公开脱敏评论。",
    {
      productId: z.string().describe("商品 ID"),
      pageSize: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe("每页返回条数，默认 20，上限 100"),
    },
    async ({ productId, pageSize }) => {
      try {
        const data = await service.readReviews(
          productId,
          pageSize ?? 20,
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
              text: `读取评论失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
