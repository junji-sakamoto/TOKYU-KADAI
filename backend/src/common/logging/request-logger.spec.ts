// 頼みごとのログ（docs/テスト設計/03_窓口.md 段階0の LG、docs/非機能要件.md 4章）。
// ここでは、まねの頼みと返事で、ログの1行の中身を確かめる。本物のアプリを通した確かめは test/app.int-spec.ts
import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { ERROR_ID } from "../api-error.filter.js";
import { requestLogger } from "./request-logger.js";

/** まねの頼みと返事を作り、ログの部品に通して、返し終えたときに書いた1行を返す */
function logLine(options: {
  method?: string;
  url: string;
  status: number;
  headers?: Record<string, string>;
  errorId?: string;
  userId?: string;
}): string | undefined {
  const writer = { log: vi.fn<(message: string) => void>() };
  const times = [100, 112.4];
  const logger = requestLogger(writer, () => options.userId, () => times.shift() ?? 0);
  const request = { method: options.method ?? "GET", originalUrl: options.url, headers: options.headers ?? {} };
  const response = Object.assign(new EventEmitter(), { statusCode: options.status }) as unknown as Response;
  if (options.errorId) (response as unknown as Record<symbol, string>)[ERROR_ID] = options.errorId;
  const next = vi.fn<() => void>();
  logger(request as unknown as Request, response, next);
  expect(next).toHaveBeenCalledOnce();
  (response as unknown as EventEmitter).emit("finish");
  return writer.log.mock.calls[0]?.[0] as string | undefined;
}

describe("requestLogger", () => {
  // LG-01
  it("頼みごとに、メソッド・パス・状態・時間・ユーザーを1行で出す", () => {
    expect(logLine({ method: "POST", url: "/api/events", status: 201 })).toBe("POST /api/events 201 12ms user=-");
  });

  it("ログインしていれば、ユーザーの ID を出す", () => {
    expect(logLine({ url: "/api/me", status: 200, userId: "42" })).toBe("GET /api/me 200 12ms user=42");
  });

  // LG-03
  it("パスの「?」から先と、Cookie などの見出しを出さない", () => {
    const line = logLine({
      url: "/api/events?token=秘密のトークン",
      status: 200,
      headers: { cookie: "access_token=秘密のクッキー", authorization: "Bearer 秘密の合言葉" },
    });
    expect(line).toBe("GET /api/events 200 12ms user=-");
  });

  // LG-04
  it("エラー番号があれば、行の最後に付ける", () => {
    expect(logLine({ url: "/api/x", status: 500, errorId: "abc" })).toBe("GET /api/x 500 12ms user=- errorId=abc");
  });

  // LG-05
  it("/api/health は、200 のときは書かず、503 のときは書く", () => {
    expect(logLine({ url: "/api/health", status: 200 })).toBeUndefined();
    expect(logLine({ url: "/api/health", status: 503, errorId: "x" })).toBe("GET /api/health 503 12ms user=- errorId=x");
  });
});
