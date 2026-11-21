import { ServerConfigManager } from "../user-config";
import { RequestContextManager } from "../request-context";

/** 当前会话 ID，/call-tool 等非 SSE 入口回退到 default。 */
export function getSessionId(): string {
  return RequestContextManager.getCurrentSessionId() || "default";
}

/** 读取当前会话已保存的商城 Cookie。 */
export function getCookie(configManager: ServerConfigManager): string {
  return configManager.getUserConfig(getSessionId())?.cookie || "";
}
