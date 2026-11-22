// 商城 HTTP API baseURL，通过环境变量 SHOP_BASE_URL 配置。
// 例如本地 http://localhost:3000 或 Railway 部署地址。此处不硬编码任何 token / 密钥。
export function getShopBaseUrl(): string {
  return (process.env.SHOP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
}

// 商城结构化 HTTP API 统一前缀（见 agent-api.md）。
export const SHOP_API_PREFIX = "/api/v1";

// 商城服务端会话 Cookie 名（登录后由 /auth/login 或 /auth/register 下发）。
export const SESSION_COOKIE_NAME = "ai_shop_session";

// 商城服务端用于识别受信任 MCP 调用方的共享凭证；与商城 MCP_AUTH_TOKEN 保持一致。
export const MCP_AUTH_HEADER = "x-mcp-auth-token";

export function getMcpAuthToken(): string {
  return process.env.MCP_AUTH_TOKEN?.trim() ?? "";
}
