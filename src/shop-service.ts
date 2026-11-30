import axios from "axios";
import { getShopBaseUrl, SHOP_API_PREFIX } from "./config";

// 统一错误类型，保留上游业务错误码与说明，供工具层返回 isError。
export class ShopApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ShopApiError";
  }
}

/**
 * 封装对商城结构化 HTTP API 的调用。
 * 统一使用 OAuth Bearer Token，不复制任何价格 / 库存 / 状态机逻辑。
 */
export class ShopService {
  private readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl ?? `${getShopBaseUrl()}${SHOP_API_PREFIX}`;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private static bearerHeaders(accessToken?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return headers;
  }

  private static throwError(error: unknown): never {
    if (axios.isAxiosError(error) && error.response) {
      const data = error.response.data as
        | { code?: string; message?: string; error?: string; error_description?: string }
        | undefined;
      if (data?.code) throw new ShopApiError(data.code, data.message || data.code);
      if (data?.error) throw new ShopApiError(data.error, data.error_description || data.error);
      throw new ShopApiError(`HTTP_${error.response.status}`, error.message);
    }
    throw error instanceof Error ? error : new Error(String(error));
  }

  /** 自然语言检索商品。 */
  async search(query: string, pageSize: number, accessToken: string) {
    try {
      const response = await axios.post(
        this.url("/assistant/search"),
        { query, pageSize },
        { headers: ShopService.bearerHeaders(accessToken) },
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
    accessToken: string,
  ) {
    try {
      const response = await axios.post(
        this.url("/assistant/cart/reconcile"),
        { items, idempotencyKey },
        { headers: ShopService.bearerHeaders(accessToken) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 基于 cartVersion 报价，返回 quoteId。 */
  async quoteCart(cartVersion: number, accessToken: string) {
    try {
      const response = await axios.post(
        this.url("/assistant/cart/quote"),
        { cartVersion },
        { headers: ShopService.bearerHeaders(accessToken) },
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
    accessToken: string,
  ) {
    try {
      const response = await axios.post(
        this.url("/assistant/order"),
        { cartVersion, quoteId, idempotencyKey },
        { headers: ShopService.bearerHeaders(accessToken) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 生成单商品支付短链。 */
  async createPaymentLink(productId: string, quantity: number, accessToken: string) {
    try {
      const response = await axios.post(
        this.url("/assistant/payment-links"),
        { productId, quantity },
        { headers: ShopService.bearerHeaders(accessToken) },
      );
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }

  /** 分页读取公开评论。 */
  async readReviews(productId: string, pageSize: number, accessToken: string) {
    try {
      const response = await axios.get(this.url("/products/reviews"), {
        params: { productId, pageSize },
        headers: ShopService.bearerHeaders(accessToken),
      });
      return response.data;
    } catch (error) {
      ShopService.throwError(error);
    }
  }
}
