import { ShopApiError } from "../shop-service";

// 统一工具失败返回：标记 isError 并保留上游业务错误码，供调用方据此决策。
export function toolErrorResult(prefix: string, error: unknown) {
  const code = error instanceof ShopApiError ? error.code : undefined;
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: `${prefix}${code ? ` [${code}]` : ""}: ${message}`,
      },
    ],
  };
}
