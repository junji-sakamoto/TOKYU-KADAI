import type { CookieOptions, Response } from "express";
import { REFRESH_TOKEN_TTL_MS } from "./tokens.js";

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";

/**
 * 2つの Cookie の付け方（docs/機能定義書/01_新規登録とログイン.md 4.2 の表）。
 * - access_token の Path は /（リアルタイムの通信でも送るため）、refresh_token は /api/auth だけに送る
 * - アクセストークンの Cookie も、期限を7日にする。Cookie ごと消えると、サーバーが「期限切れ」ではなく
 *   「ログインしていない」と答え、画面が出し直しをできなくなるため
 */
function options(path: string, secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: "strict", secure, path };
}

export function setAuthCookies(
  response: Response,
  tokens: { accessToken: string; refreshToken: string },
  secure: boolean,
): void {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, { ...options("/", secure), maxAge: REFRESH_TOKEN_TTL_MS });
  response.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...options("/api/auth", secure), maxAge: REFRESH_TOKEN_TTL_MS });
}

/** 2つの Cookie を消す（Max-Age=0） */
export function clearAuthCookies(response: Response, secure: boolean): void {
  response.cookie(ACCESS_COOKIE, "", { ...options("/", secure), maxAge: 0 });
  response.cookie(REFRESH_COOKIE, "", { ...options("/api/auth", secure), maxAge: 0 });
}
