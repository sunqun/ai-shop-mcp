import { AsyncLocalStorage } from "async_hooks";
import type { ServerConfigManager } from "./user-config";

/**
 * 请求上下文接口
 */
export interface RequestContext {
  /** 当前请求的会话 ID */
  sessionId: string;
  /** SSE 侧的配置管理器（与 server 共用同一实例） */
  configManager?: ServerConfigManager;
}

/**
 * 请求上下文管理器
 * 使用 AsyncLocalStorage 在异步链路中透传 sessionId。
 */
export class RequestContextManager {
  private static asyncLocalStorage = new AsyncLocalStorage<RequestContext>();

  static run<T>(
    sessionId: string,
    callback: () => T,
    configManager?: ServerConfigManager,
  ): T {
    const context: RequestContext = { sessionId, configManager };
    return this.asyncLocalStorage.run(context, callback);
  }

  static getCurrentSessionId(): string | null {
    return this.asyncLocalStorage.getStore()?.sessionId ?? null;
  }

  static getContext(): RequestContext | null {
    return this.asyncLocalStorage.getStore() ?? null;
  }

  static getConfigManager(): ServerConfigManager | null {
    return this.getContext()?.configManager ?? null;
  }
}
