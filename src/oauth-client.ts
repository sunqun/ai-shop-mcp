import { createHash, randomBytes } from "node:crypto";
import axios from "axios";
import {
  getShopBaseUrl,
  getShopClientId,
  getShopClientSecret,
  getShopRedirectUri,
  OAUTH_SCOPES,
} from "./config";

export type TokenResult = {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  refresh_token: string;
};

export function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function codeChallengeFor(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function randomState(): string {
  return randomBytes(16).toString("base64url");
}

export function buildAuthorizeUrl(state: string, codeChallenge: string): string {
  const url = new URL(`${getShopBaseUrl()}/oauth/authorize`);
  url.searchParams.set("client_id", getShopClientId());
  url.searchParams.set("redirect_uri", getShopRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", OAUTH_SCOPES);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

function basicAuth(): string {
  return Buffer.from(`${getShopClientId()}:${getShopClientSecret()}`).toString("base64");
}

// 令牌端点按 RFC 6749 返回 { error, error_description }；这里透传具体原因，避免只看到 axios 的状态码信息。
function throwTokenError(error: unknown): never {
  if (axios.isAxiosError(error) && error.response) {
    const data = error.response.data as
      | { error?: string; error_description?: string }
      | undefined;
    if (data?.error) {
      throw new Error(`${data.error}: ${data.error_description || data.error}`);
    }
  }
  throw error instanceof Error ? error : new Error(String(error));
}

export async function exchangeCode(code: string, codeVerifier: string): Promise<TokenResult> {
  try {
    const response = await axios.post(
      `${getShopBaseUrl()}/api/oauth/token`,
      {
        grant_type: "authorization_code",
        code,
        code_verifier: codeVerifier,
        redirect_uri: getShopRedirectUri(),
      },
      {
        headers: {
          Authorization: `Basic ${basicAuth()}`,
          "Content-Type": "application/json",
        },
      },
    );
    return response.data as TokenResult;
  } catch (error) {
    throwTokenError(error);
  }
}

export async function refreshAccessToken(refreshToken: string): Promise<TokenResult> {
  try {
    const response = await axios.post(
      `${getShopBaseUrl()}/api/oauth/token`,
      { grant_type: "refresh_token", refresh_token: refreshToken },
      {
        headers: {
          Authorization: `Basic ${basicAuth()}`,
          "Content-Type": "application/json",
        },
      },
    );
    return response.data as TokenResult;
  } catch (error) {
    throwTokenError(error);
  }
}
