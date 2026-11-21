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

import packageJson from "../package.json";

interface SessionEntry {
  server: McpServer;
  transport: SSEServerTransport;
}

export class ShopMcpServer {
  /** 用于 /tools、/call-tool 等 HTTP 端点的单例 server（无 transport） */
  private readonly server: McpServer;
  /** 按 sessionId 维护多个 SSE 会话，避免重连时覆盖导致 error/拉取不到 tools */
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly shopService: ShopService;
  private readonly configManager: ServerConfigManager;

  constructor() {
    this.server = new McpServer({
      name: packageJson.name,
      version: packageJson.version,
    });
    this.shopService = new ShopService();
    this.configManager = new ServerConfigManager();
    this.registerToolsOn(this.server);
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
        const headers = req.headers;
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
        this.sessions.set(sessionId, { server: sessionServer, transport });

        transport.onclose = () => {
          console.log(`[Server] SSE transport closed, sessionId: ${sessionId}`);
          this.sessions.delete(sessionId);
        };

        console.log(
          `[Server] Session ID: ${sessionId}, 当前会话数: ${this.sessions.size}`,
        );

        if (sessionId) {
          const username =
            (headers["shop_username"] as string) ||
            (headers["x_shop_username"] as string) ||
            "";
          const password =
            (headers["shop_password"] as string) ||
            (headers["x_shop_password"] as string) ||
            "";
          this.configManager.setUserConfig(sessionId, { username, password });
          console.log(`[Server] 已保存用户配置到 sessionId: ${sessionId}`);
        } else {
          console.warn("[Server] 未获取到 sessionId，无法保存用户配置");
        }
      } catch (error) {
        console.error("SSE connection error:", error);
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to establish SSE connection" });
        }
      }
    });

    app.get("/health", (_req: Request, res: Response) => {
      res.status(200).json({
        status: "ok",
        version: packageJson.version,
        timestamp: new Date().toISOString(),
      });
    });

    app.get("/tools", async (_req: Request, res: Response) => {
      try {
        const request = {
          jsonrpc: "2.0" as const,
          id: 1,
          method: "tools/list" as const,
          params: {},
        };
        const result = await (this.server as any).server.handleRequest(request);
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        console.error("[List Tools] Error:", error);
        res.status(500).json({
          success: false,
          error: `Failed to list tools: ${error}`,
        });
      }
    });

    app.post("/call-tool", async (req: Request, res: Response) => {
      try {
        const { toolName, arguments: toolArgs } = req.body as {
          toolName: string;
          arguments: Record<string, unknown>;
        };

        if (!toolName) {
          res.status(400).json({ success: false, error: "toolName is required" });
          return;
        }

        console.log(
          `[Call Tool] Calling tool: ${toolName} with args:`,
          JSON.stringify(toolArgs, null, 2),
        );

        const request = {
          jsonrpc: "2.0" as const,
          id: Date.now(),
          method: "tools/call" as const,
          params: { name: toolName, arguments: toolArgs || {} },
        };

        const result = await (this.server as any).server.handleRequest(request);
        res.status(200).json({ success: true, toolName, result });
      } catch (error) {
        console.error("[Call Tool] Error:", error);
        const message = error instanceof Error ? error.message : String(error);
        res.status(500).json({
          success: false,
          error: `Failed to call tool: ${message}`,
        });
      }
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

      let entry: SessionEntry | undefined;
      if (sessionId) {
        entry = this.sessions.get(sessionId);
      }
      let effectiveSessionId = sessionId;
      if (!entry && this.sessions.size > 0) {
        const keys = [...this.sessions.keys()];
        effectiveSessionId = keys[0];
        entry = this.sessions.get(effectiveSessionId);
        if (this.sessions.size > 1 && !sessionId) {
          console.warn(
            "[Server] POST /messages 未带 sessionId，使用最早会话:",
            effectiveSessionId,
            "当前会话数:",
            this.sessions.size,
          );
        }
      }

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

      if (!effectiveSessionId) {
        effectiveSessionId =
          [...this.sessions.keys()].find((k) => this.sessions.get(k) === entry) || "";
      }

      try {
        const body = req.body;
        await RequestContextManager.run(effectiveSessionId, async () => {
          await entry!.transport.handlePostMessage(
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
