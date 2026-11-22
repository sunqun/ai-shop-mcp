import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getSessionId } from "./context";

export const initShopLoginTool = function (
  server: McpServer,
  service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_login",
    "登录 AI 商城（可选注册）。一次完成「会话 Cookie + AI 自助下单授权」，后续购物工具复用该会话 Cookie。",
    {
      username: z.string().optional().describe("商城用户名（不填则用 MCP headers 的 shop_username，再回退 .env 的 SHOP_USERNAME）"),
      password: z.string().optional().describe("商城密码（不填则用 MCP headers 的 shop_password，再回退 .env 的 SHOP_PASSWORD）"),
      register: z
        .boolean()
        .optional()
        .describe("为 true 时先注册新账号（默认 false 走登录）"),
    },
    async ({ username, password, register }) => {
      const sessionId = getSessionId();
      const stored = configManager.getUserConfig(sessionId);
      const finalUsername = username || stored?.username || process.env.SHOP_USERNAME || "";
      const finalPassword = password || stored?.password || process.env.SHOP_PASSWORD || "";
      if (!finalUsername || !finalPassword) {
        return {
          content: [
            {
              type: "text",
              text: "缺少登录账号：请传入 username/password，或在 MCP 配置 headers 提供 shop_username/shop_password，或在 .env 配置 SHOP_USERNAME/SHOP_PASSWORD。",
            },
          ],
        };
      }
      try {
        const result = await service.login(finalUsername, finalPassword, register === true);
        configManager.setUserConfig(sessionId, {
          username: finalUsername,
          password: finalPassword,
          cookie: result.cookie,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { loggedIn: true, user: result.user },
                null,
                2,
              ),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `登录失败: ${error instanceof Error ? error.message : error}`,
            },
          ],
        };
      }
    },
  );
};
