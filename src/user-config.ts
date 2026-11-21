/**
 * 用户配置（内存存储），以 sessionId 为 key。
 * 一次 shop_login 同时完成「会话 Cookie + AI 自助下单授权」。
 */
export interface UserConfig {
  username?: string;
  password?: string;
  cookie?: string;
}

interface ConfigStore {
  [sessionId: string]: UserConfig;
}

/**
 * 服务器端配置管理类（内存存储）。
 * 与 SSE 多会话机制配合，按 sessionId 隔离不同连接的 Cookie。
 */
export class ServerConfigManager {
  private config: ConfigStore = {};

  constructor() {
    console.log("[ServerConfigManager] 初始化配置管理器");
  }

  getUserConfig(sessionId: string): UserConfig | null {
    return this.config[sessionId] || null;
  }

  setUserConfig(sessionId: string, config: UserConfig): boolean {
    this.config[sessionId] = config;
    console.log(`[ServerConfigManager] 设置用户配置成功: ${sessionId}`);
    return true;
  }

  updateUserConfig(
    sessionId: string,
    partialConfig: Partial<UserConfig>,
  ): boolean {
    const existing = this.getUserConfig(sessionId);
    if (!existing) {
      console.error(`[ServerConfigManager] 用户配置不存在: ${sessionId}`);
      return false;
    }
    this.config[sessionId] = { ...existing, ...partialConfig };
    console.log(`[ServerConfigManager] 更新用户配置成功: ${sessionId}`);
    return true;
  }

  deleteUserConfig(sessionId: string): boolean {
    if (!this.config[sessionId]) return false;
    delete this.config[sessionId];
    console.log(`[ServerConfigManager] 删除用户配置成功: ${sessionId}`);
    return true;
  }

  clearAll(): void {
    this.config = {};
    console.log("[ServerConfigManager] 清空所有配置");
  }
}
