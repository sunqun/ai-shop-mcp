import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { IncomingMessage, ServerResponse } from "http";
import express, { Request, Response } from "express";
import { ShopService } from "./shop-service";
import { initShopLoginTool } from "./tools/shop-login";
import { initShopSearchTool } from "./tools/shop-search";
import { initShopAddToCartTool } from "./tools/shop-add-to-cart";
import { initShopQuoteTool } from "./tools/shop-quote";
import { initShopSubmitOrderTool } from "./tools/shop-submit-order";
import { initShopPaymentLinkTool } from "./tools/shop-payment-link";
import { initShopReviewsTool } from "./tools/shop-reviews";
import { ServerConfigManager } from "./user-config";
import { RequestContextManager } from "./request-context";
import { exchangeCode } from "./oauth-client";

import packageJson from "../package.json";

interface SessionEntry {
  server: McpServer;
  transport: SSEServerTransport;
}

export class ShopMcpServer {
  /** 按 sessionId 维护多个 SSE 会话，避免重连时覆盖导致 error/拉取不到 tools */
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly shopService: ShopService;
  private readonly configManager: ServerConfigManager;

  constructor() {
    this.shopService = new ShopService();
    this.configManager = new ServerConfigManager();
  }

  private registerToolsOn(server: McpServer) {
    initShopLoginTool(server, this.shopService, this.configManager);
    initShopSearchTool(server, this.shopService, this.configManager);
    initShopAddToCartTool(server, this.shopService, this.configManager);
    initShopQuoteTool(server, this.shopService, this.configManager);
    initShopSubmitOrderTool(server, this.shopService, this.configManager);
    initShopPaymentLinkTool(server, this.shopService, this.configManager);
    initShopReviewsTool(server, this.shopService, this.configManager);
  }

  async startHttpServer() {
    const app = express();
    app.use(express.json());

    app.get("/sse", async (req: Request, res: Response) => {
      try {
        console.log("Received GET request to /sse (establishing SSE stream)");
        const query = req.query;
        const queryString = Object.entries(query)
          .map(([key, value]) => `${key}=${value}`)
          .join("&");
        const url = `/messages?${queryString}`;

        const transport = new SSEServerTransport(
          url,
          res as unknown as ServerResponse<IncomingMessage>,
        );
        const sessionServer = new McpServer({
          name: packageJson.name,
          version: packageJson.version,
        });
        this.registerToolsOn(sessionServer);
        await sessionServer.connect(transport);

        const sessionId = transport.sessionId;
        this.configManager.openSession(sessionId);
        this.sessions.set(sessionId, { server: sessionServer, transport });

        transport.onclose = () => {
          console.log(`[Server] SSE transport closed, sessionId: ${sessionId}`);
          this.sessions.delete(sessionId);
          this.configManager.closeSession(sessionId);
        };

        console.log(
          `[Server] Session ID: ${sessionId}, 当前会话数: ${this.sessions.size}`,
        );
      } catch (error) {
        console.error("SSE connection error:", error);
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to establish SSE connection" });
        }
      }
    });

    app.get("/oauth/callback", async (req: Request, res: Response) => {
      const code = typeof req.query.code === "string" ? req.query.code : "";
      const state = typeof req.query.state === "string" ? req.query.state : "";
      const error = typeof req.query.error === "string" ? req.query.error : "";
      const pending = this.configManager.getPendingAuth(state);
      if (!pending) {
        res.status(400).json({ error: "无效或过期的授权请求。" });
        return;
      }
      this.configManager.removePendingAuth(state);
      if (error) {
        res.status(400).json({ error: `授权未完成: ${error}` });
        return;
      }
      try {
        const tokens = await exchangeCode(code, pending.codeVerifier);
        const saved = this.configManager.completeAuthorization(pending, {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          tokenExpiresAt: Date.now() + tokens.expires_in * 1000,
        });
        if (!saved) {
          res.status(400).json({ error: "会话已关闭或授权已失效，请重新连接并发起授权。" });
          return;
        }
        res.send("授权成功，可返回继续使用。");
      } catch (error) {
        res.status(500).json({
          error: `授权失败: ${error instanceof Error ? error.message : error}`,
        });
      }
    });

    app.get("/health", (_req: Request, res: Response) => {
      res.status(200).json({
        status: "ok",
        version: packageJson.version,
        timestamp: new Date().toISOString(),
      });
    });

    app.post("/messages", async (req: Request, res: Response) => {
      const query = req.query;
      const headers = req.headers;
      const urlQuery =
        typeof req.url === "string"
          ? new URL(req.url, "http://localhost").searchParams
          : null;
      const sessionId = (
        (query._sessionId as string) ||
        (query.sessionId as string) ||
        (urlQuery?.get("sessionId") || urlQuery?.get("_sessionId") || "") ||
        (headers["mcp-session-id"] as string) ||
        (headers["x-session-id"] as string) ||
        ""
      ).trim();

      const entry = sessionId ? this.sessions.get(sessionId) : undefined;

      if (!entry) {
        console.error(
          `[Server] 未找到 sessionId: ${sessionId || "(空)"}，当前会话: ${[...this.sessions.keys()].join(", ") || "(无)"}`,
        );
        res.status(400).json({
          error: sessionId
            ? `Session not found: ${sessionId}. Try reconnecting (reload Cursor/Trae MCP).`
            : "Missing sessionId. Please connect to /sse first.",
        });
        return;
      }

      try {
        const body = req.body;
        await RequestContextManager.run(sessionId, async () => {
          await entry.transport.handlePostMessage(
            req as unknown as IncomingMessage,
            res as unknown as ServerResponse<IncomingMessage>,
            body,
          );
        });
      } catch (error) {
        console.error("handlePostMessage error:", error);
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to handle message" });
        }
      }
    });

    const port = Number(process.env.PORT) || 8079;
    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  }
}
