import type { Request } from "express";
import type { Env } from "./env.js";

/**
 * 接続元の IP アドレス。回数の制限（機能定義書 01 4.3）だけに使う。
 * 公開先（Render）は手前で Cloudflare を通り、Cloudflare が `CF-Connecting-IP` に利用者の IP アドレスを入れる（RaiseChat と同じ）。
 * 見出し（ヘッダー）は送る側が偽れるので、本番のこの1つのほかは信じない。
 */
export function clientIp(request: Request, nodeEnv: Env["NODE_ENV"]): string {
  const fromCloudflare = nodeEnv === "production" ? request.get("cf-connecting-ip") : undefined;
  return fromCloudflare ?? request.socket.remoteAddress ?? "unknown";
}
