// 商城 HTTP API baseURL，通过环境变量 SHOP_BASE_URL 配置。
export function getShopBaseUrl(): string {
  return (process.env.SHOP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
}

// 商城结构化 HTTP API 统一前缀。
export const SHOP_API_PREFIX = "/api/v1";

// OAuth 实例级 client 配置（enrollment 后由管理员配置到环境变量）。
export function getShopClientId(): string {
  return process.env.SHOP_CLIENT_ID?.trim() ?? "";
}

export function getShopClientSecret(): string {
  return process.env.SHOP_CLIENT_SECRET?.trim() ?? "";
}

export function getShopRedirectUri(): string {
  return (process.env.SHOP_REDIRECT_URI || "http://localhost:8079/oauth/callback").trim();
}

// 授权时请求的 scope（空格分隔）。
export const OAUTH_SCOPES = "catalog:read reviews:read cart:write order:create payment_link:create";

// 启动时校验 OAuth 配置（fail-closed）：凭证缺失或回调地址不合规直接报错，避免健康检查正常但授权始终失败。
export function validateOAuthConfig(): void {
  if (!getShopClientId()) {
    throw new Error("缺少 SHOP_CLIENT_ID：请先在商城完成实例登记（enrollment）后配置。");
  }
  if (!getShopClientSecret()) {
    throw new Error("缺少 SHOP_CLIENT_SECRET：请先在商城完成实例登记（enrollment）后配置。");
  }
  let url: URL;
  try {
    url = new URL(getShopRedirectUri());
  } catch {
    throw new Error("SHOP_REDIRECT_URI 不是合法 URL。");
  }
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("SHOP_REDIRECT_URI 必须为 HTTPS（本地开发可用 http://localhost）。");
  }
}
