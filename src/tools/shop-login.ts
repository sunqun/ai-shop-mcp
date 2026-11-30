import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ShopService } from "../shop-service";
import { ServerConfigManager } from "../user-config";
import { getSessionId } from "./context";
import { generateCodeVerifier, codeChallengeFor, randomState, buildAuthorizeUrl } from "../oauth-client";

export const initShopLoginTool = function (
  server: McpServer,
  _service: ShopService,
  configManager: ServerConfigManager,
) {
  server.tool(
    "shop_login",
    "发起商城 OAuth 授权，返回授权链接，请在浏览器打开完成登录与授权。",
    async () => {
      const sessionId = getSessionId();
      const codeVerifier = generateCodeVerifier();
      const state = randomState();
      configManager.setPendingAuth(state, { sessionId, codeVerifier, createdAt: Date.now() });
      const url = buildAuthorizeUrl(state, codeChallengeFor(codeVerifier));
      return {
        content: [
          { type: "text", text: `请在浏览器打开以下链接完成授权：\n${url}` },
        ],
      };
    },
  );
};
