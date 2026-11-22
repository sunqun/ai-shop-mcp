import axios from "axios";
import { getShopBaseUrl, SHOP_API_PREFIX, SESSION_COOKIE_NAME, getMcpAuthToken, MCP_AUTH_HEADER } from "./config";

export interface ShopUser {
  userid: string;
  username: string;
  isAuthorized: boolean;
}

export interface LoginResult {
  cookie: string;
  user: ShopUser;
}

/**
 * 封装对商城结构化 HTTP API 的调用。
 * 统一管理 Cookie 与 UTF-8 请求体，不复制任何价格 / 库存 / 状态机逻辑。
 */
export class ShopService {
  private readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl ?? `${getShopBaseUrl()}${SHOP_API_PREFIX}`;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private static jsonHeaders(cookie?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
    };
    if (cookie) headers.Cookie = cookie;
    return headers;
  }

  private static mcpHeaders(cookie?: string): Record<string, string> {
    const headers = ShopService.jsonHeaders(cookie);
    const token = getMcpAuthToken();
    if (token) headers[MCP_AUTH_HEADER] = token;
    return headers;
  }

  private static extractSessionCookie(setCookie: string[] | undefined): string {
    if (!setCookie || setCookie.length === 0) return "";
    const found = setCookie.find((c) =>
      c.split(";")[0].startsWith(`${SESSION_COOKIE_NAME}=`),
    );
    return found ? found.split(";")[0] : "";
  }

  private static throwError(error: unknown): never {
    if (axios.isAxiosError(error) && error.response) {
      const data = error.response.data as
        | { message?: string; error?: string }
        | undefined;
      throw new Error(data?.message || data?.error || error.message);
    }
    throw error instanceof Error ? error : new Error(String(error));
  }

  /**
   * 登录 / 注册并返回会话 Cookie。
   * 登录时携带 authorizationConsent 一次完成授权；注册后需补一次授权。
   */
  async login(
    username: string,
    password: string,
    register: boolean,
  ): Promise<LoginResult> {
    try {
      const path = register ? "/auth/register" : "/auth/login";
      const body = register
        ? { username, password, confirmPassword: password }
        : { username, password, authorizationConsent: true };

      const response = await axios.post(this.url(path), body, {
        headers: ShopService.jsonHeaders(),
      });

      const cookie = ShopService.extractSessionCookie(
        response.headers["set-cookie"],
      );
      if (!cookie) {
        throw new Error("登录未返回会话 Cookie（ai_shop_session）");
      }

      let user = response.data?.user as ShopUser | undefined;

      if (register && user && !user.isAuthorized) {
        const auth = await axios.post(
          this.url("/me/authorization"),
          { consent: true },
          { headers: ShopService.jsonHeaders(cookie) },
        );
        user = (auth.data?.user as ShopUser | undefined) ?? user;
      }

      return { cookie, user: user as ShopUser };
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 自然语言检索商品。 */
  async search(query: string, pageSize: number, cookie: string) {
    try {
      const response = await axios.post(
        this.url("/assistant/search"),
        { query, pageSize },
        { headers: ShopService.jsonHeaders(cookie) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 合并 AI 购物车并锁定库存，返回 cartVersion。 */
  async reconcileCart(
    items: { id: string; quantity: number }[],
    idempotencyKey: string,
    cookie: string,
  ) {
    try {
      const response = await axios.post(
        this.url("/assistant/cart/reconcile"),
        { items, idempotencyKey },
        { headers: ShopService.jsonHeaders(cookie) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 基于 cartVersion 报价，返回 quoteId。 */
  async quoteCart(cartVersion: number, cookie: string) {
    try {
      const response = await axios.post(
        this.url("/assistant/cart/quote"),
        { cartVersion },
        { headers: ShopService.mcpHeaders(cookie) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 按 cartVersion + quoteId 下单，返回 orderGroupId。 */
  async submitOrder(
    cartVersion: number,
    quoteId: string,
    idempotencyKey: string,
    cookie: string,
  ) {
    try {
      const response = await axios.post(
        this.url("/assistant/order"),
        { cartVersion, quoteId, idempotencyKey },
        { headers: ShopService.mcpHeaders(cookie) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 生成单商品支付短链。 */
  async createPaymentLink(
    productId: string,
    quantity: number,
    cookie: string,
  ) {
    try {
      const response = await axios.post(
        this.url("/assistant/payment-links"),
        { productId, quantity },
        { headers: ShopService.jsonHeaders(cookie) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 分页读取公开评论。 */
  async readReviews(productId: string, pageSize: number, cookie: string) {
    try {
      const response = await axios.get(this.url("/products/reviews"), {
        params: { productId, pageSize },
        headers: cookie ? { Cookie: cookie } : {},
      });
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }
}
