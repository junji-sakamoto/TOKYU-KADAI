import { Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { ERROR_ID, type ResponseWithErrorId } from "../api-error.filter.js";

/** ログを書く先。テストでは、まねの部品に差しかえて中身を確かめる */
export type LogWriter = { log(message: string): void };

/** ログインした人の ID を取り出す。ログインは段階1で作るので、今はいつも空 */
export type UserIdOf = (request: Request) => string | undefined;

/**
 * 頼みごとに、返し終えたときに1行のログを出す（docs/非機能要件.md 4章）。
 * 例：`GET /api/events 200 12ms user=-`、`GET /api/health 503 5001ms user=- errorId=…`
 * - 秘密を書かないため、メソッド・パス・状態・時間・ユーザーの ID・エラー番号だけを書く。
 *   Cookie などの見出しと本文は書かない。パスの「?」から先（token= など）も書かない
 * - /api/health は、Render が何度も確かめるので、200 のときは書かない（ログが埋まらないように）
 */
export function requestLogger(
  writer: LogWriter = new Logger("HTTP"),
  userIdOf: UserIdOf = () => undefined,
  now: () => number = () => performance.now(),
) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const path = request.originalUrl.split("?")[0];
    const started = now();
    response.on("finish", () => {
      if (path === "/api/health" && response.statusCode === 200) return;
      const errorId = (response as ResponseWithErrorId)[ERROR_ID];
      const parts = [
        request.method,
        path,
        String(response.statusCode),
        `${Math.round(now() - started)}ms`,
        `user=${userIdOf(request) ?? "-"}`,
      ];
      if (errorId) parts.push(`errorId=${errorId}`);
      writer.log(parts.join(" "));
    });
    next();
  };
}
