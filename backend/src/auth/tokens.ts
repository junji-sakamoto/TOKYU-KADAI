import { createHash, randomBytes } from "node:crypto";

/** リフレッシュトークンの期限（7日）。2つの Cookie の Max-Age も同じ（機能定義書 01 4.2） */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 推測できない乱数（32バイト）のリフレッシュトークンを作る */
export function newRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** データベースに保存するのは、SHA-256 のハッシュ（16進の64文字）だけ（データ設計 2.3） */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
