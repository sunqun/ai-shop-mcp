import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getCookie } from "./context";

export const initShopSearchTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_search",
    "用自然语言检索商城商品，返回商品列表与澄清/意图摘要。",
    {
      query: z.string().describe("自然语言商品检索，如「找一个价格合适的蓝牙耳机」"),
      pageSize: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe("每页返回条数，默认 20，上限 100"),
    },
    async ({ query, pageSize }) => {
      try {
        const data = await service.search(query, pageSize ?? 20, getCookie(configManager));
        return {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `搜索失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
