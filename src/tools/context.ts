import { ServerConfigManager, TokenStore } from "../user-config";
import { RequestContextManager } from "../request-context";
import { refreshAccessToken } from "../oauth-client";
import { ShopApiError } from "../shop-service";

/** 当前会话 ID，无请求上下文时回退到 default。 */
export function getSessionId(): string {
  return RequestContextManager.getCurrentSessionId() || "default";
}

// 每个 session 的刷新 single-flight，避免并发重复刷新触发重放检测。
const refreshing = new WeakMap<ServerConfigManager, Map<string, {
  tokens: TokenStore;
  promise: Promise<string>;
}>>();

/** 读取或刷新 token；异步等待期间会话或授权变更时终止本次操作。 */
export async function getValidAccessToken(configManager: ServerConfigManager): Promise<string> {
  const sessionId = getSessionId();
  if (!configManager.isSessionActive(sessionId)) {
    throw new ShopApiError("SESSION_CLOSED", "会话已关闭，请重新连接。");
  }
  const tokens = configManager.getTokens(sessionId);
  if (tokens.accessToken && tokens.tokenExpiresAt && tokens.tokenExpiresAt > Date.now() + 60_000) {
    return tokens.accessToken;
  }
  const refreshToken = tokens.refreshToken;
  if (!refreshToken) return tokens.accessToken || "";

  let sessionRefreshes = refreshing.get(configManager);
  if (!sessionRefreshes) {
    sessionRefreshes = new Map();
    refreshing.set(configManager, sessionRefreshes);
  }
  const existing = sessionRefreshes.get(sessionId);
  if (existing?.tokens === tokens) return existing.promise;

  const assertCurrentAuthorization = () => {
    if (!configManager.isSessionActive(sessionId)) {
      throw new ShopApiError("SESSION_CLOSED", "会话已关闭，请重新连接。");
    }
    if (configManager.getTokens(sessionId) !== tokens) {
      throw new ShopApiError("AUTHORIZATION_CHANGED", "授权已变更，请重新执行操作。");
    }
  };

  const promise = (async () => {
    let result;
    try {
      result = await refreshAccessToken(refreshToken);
    } catch {
      // 只有授权未变更时才能回退；不得在断线或切换账号后使用旧凭证。
      assertCurrentAuthorization();
      return tokens.accessToken || "";
    }
    assertCurrentAuthorization();
    const saved = configManager.setTokens(sessionId, {
      accessToken: result.access_token,
      refreshToken: result.refresh_token,
      tokenExpiresAt: Date.now() + result.expires_in * 1000,
    }, tokens);
    if (!saved) throw new ShopApiError("AUTHORIZATION_CHANGED", "授权已变更，请重新执行操作。");
    return result.access_token;
  })();
  sessionRefreshes.set(sessionId, { tokens, promise });
  try {
    return await promise;
  } finally {
    if (sessionRefreshes.get(sessionId)?.promise === promise) sessionRefreshes.delete(sessionId);
  }
}
