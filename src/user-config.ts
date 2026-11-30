export interface TokenStore {
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
}

export interface PendingAuth {
  sessionId: string;
  codeVerifier: string;
  createdAt: number;
}

interface StoredPendingAuth extends PendingAuth {
  authorizationVersion: object;
}

// 授权码回调等待超时，超时后 state 视为过期作废。
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000;

interface SessionState {
  tokens: TokenStore;
  authorizationVersion: object;
}

/**
 * 服务器端配置管理（内存存储），以 sessionId 为 key 隔离 token。
 * OAuth 授权码回调通过 state 关联回发起授权的 session。
 */
export class ServerConfigManager {
  private sessions = new Map<string, SessionState>();
  private pendingAuth = new Map<string, StoredPendingAuth>();

  constructor() {
    const cleanup = setInterval(() => this.removeExpiredPendingAuth(), 60_000);
    cleanup.unref();
  }

  openSession(sessionId: string): void {
    this.closeSession(sessionId);
    this.sessions.set(sessionId, { tokens: {}, authorizationVersion: {} });
  }

  isSessionActive(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  closeSession(sessionId: string): void {
    this.sessions.delete(sessionId);
    this.removePendingAuthBySession(sessionId);
  }

  getTokens(sessionId: string): TokenStore {
    return this.sessions.get(sessionId)?.tokens || {};
  }

  setTokens(sessionId: string, tokens: TokenStore, expectedTokens?: TokenStore): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || (expectedTokens && session.tokens !== expectedTokens)) return false;
    session.tokens = { ...session.tokens, ...tokens };
    console.log(`[ServerConfigManager] 更新 token 成功: ${sessionId}`);
    return true;
  }

  removeTokens(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) session.tokens = {};
  }

  setPendingAuth(state: string, pending: PendingAuth): void {
    const session = this.sessions.get(pending.sessionId);
    if (!session) throw new Error("会话已关闭，请重新连接后授权。");
    this.removeExpiredPendingAuth();
    // 每个会话仅保留最新授权；旧链接及已经开始的旧回调同时失效。
    this.removePendingAuthBySession(pending.sessionId);
    session.authorizationVersion = {};
    this.pendingAuth.set(state, { ...pending, authorizationVersion: session.authorizationVersion });
  }

  getPendingAuth(state: string): StoredPendingAuth | null {
    const pending = this.pendingAuth.get(state);
    if (!pending) return null;
    if (Date.now() - pending.createdAt > PENDING_AUTH_TTL_MS) {
      this.pendingAuth.delete(state);
      return null;
    }
    return pending;
  }

  removePendingAuth(state: string): void {
    this.pendingAuth.delete(state);
  }

  completeAuthorization(pending: StoredPendingAuth, tokens: TokenStore): boolean {
    const session = this.sessions.get(pending.sessionId);
    if (!session || session.authorizationVersion !== pending.authorizationVersion ||
        Date.now() - pending.createdAt > PENDING_AUTH_TTL_MS) return false;
    // 授权成功后也使同一版本失效，防止重复完成。
    session.authorizationVersion = {};
    return this.setTokens(pending.sessionId, tokens);
  }

  private removeExpiredPendingAuth(): void {
    const now = Date.now();
    for (const [state, pending] of this.pendingAuth) {
      if (now - pending.createdAt > PENDING_AUTH_TTL_MS) this.pendingAuth.delete(state);
    }
  }

  removePendingAuthBySession(sessionId: string): void {
    for (const [state, pending] of this.pendingAuth) {
      if (pending.sessionId === sessionId) this.pendingAuth.delete(state);
    }
  }
}
