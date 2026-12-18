// 窓口の共通の仕組み（docs/テスト設計/03_窓口.md 段階0）。
// 本番と同じ組み立てでアプリを起動し、Supertest で窓口を呼ぶ
import { Body, Controller, ForbiddenException, Get, NotFoundException, Post } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Public } from "../src/auth/public.decorator.js";
import { TcpProxy } from "./support/tcp-proxy.js";
import { createTestApp, FIXTURE_FRONTEND_DIR, TEST_ORIGIN } from "./support/test-app.js";

/** わざと SQL らしい文字を含めて投げる、思いがけないエラー（返事に出ないことを確かめる） */
const SECRET_DETAIL = "SELECT * FROM users WHERE password = 'secret-detail'";

/** テストだけで使う窓口。わざとエラーを投げて、エラーの形を確かめる */
@Public()
@Controller("test-errors")
class TestErrorsController {
  @Get("boom")
  boom(): never {
    throw new Error(SECRET_DETAIL);
  }

  @Get("forbidden")
  forbidden(): never {
    throw new ForbiddenException();
  }

  @Get("not-found")
  notFound(): never {
    throw new NotFoundException();
  }

  @Post("echo")
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp({ extraControllers: [TestErrorsController] });
});
afterAll(async () => {
  await t.app.close();
});

describe("GET /api/health", () => {
  // HC-01、HC-05
  it("データベースにつながれば 200（ログインしなくても呼べる）", async () => {
    const response = await request(t.server).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  describe("データベースが止まったとき", () => {
    let proxy: TcpProxy;
    let down: TestApp;

    beforeAll(async () => {
      // データベースとの間に中継を置き、その中継につなぐアプリを別に作る
      const url = new URL(process.env.DATABASE_URL ?? "");
      proxy = new TcpProxy(url.hostname, Number(url.port));
      await proxy.open();
      url.hostname = "127.0.0.1";
      url.port = String(proxy.port);
      down = await createTestApp({ databaseUrl: url.href });
    });
    afterAll(async () => {
      await down.app.close();
      await proxy.close();
    });

    // HC-02、HC-03、HC-04、LG-04
    it("止まると 503 とエラー番号を返し、中身は返さずログに出す。戻れば、起動し直さなくても 200 に戻る", async () => {
      expect((await request(down.server).get("/api/health")).status).toBe(200);

      await proxy.close();
      const response = await request(down.server).get("/api/health");
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
      const errorId: string = response.body.error.errorId;
      expect(errorId).toMatch(/^[0-9a-f-]{36}$/);
      // 接続先、ユーザー名、エラーの中身を返さない
      expect(response.text).not.toMatch(/127\.0\.0\.1|test-password|ECONNREFUSED|ECONNRESET|at /);
      // ログには、同じエラー番号で中身が出る。頼みごとのログにも 503 の行が出る
      expect(down.logger.lines.some((line) => line.includes(`errorId=${errorId}`) && line.includes("データベース"))).toBe(true);
      expect(down.logger.lines).toContainEqual(expect.stringMatching(new RegExp(`^GET /api/health 503 \\d+ms user=- errorId=${errorId}$`)));

      await proxy.open();
      expect((await request(down.server).get("/api/health")).status).toBe(200);
    });
  });
});

describe("エラーの形", () => {
  // ER-01、SV-04
  it.each(["/api/no-such-api", "/api", "/api/"])("ない窓口（%s）は 404 の JSON。画面の HTML を返さない", async (path) => {
    const response = await request(t.server).get(path);
    expect(response.status).toBe(404);
    expect(response.type).toBe("application/json");
    expect(response.body).toEqual({ error: { code: "NOT_FOUND", message: "見つかりません" } });
  });

  // ER-02
  it("ない窓口は、メソッドが違っても同じ形", async () => {
    for (const response of [await request(t.server).post("/api/no-such-api"), await request(t.server).delete("/api/health")]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });

  // ER-03、ER-04、LG-04
  it("思いがけないエラーは 500 で、中身を返さない。返事とログのエラー番号が同じ", async () => {
    const response = await request(t.server).get("/api/test-errors/boom");
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.text).not.toContain("secret-detail");
    expect(response.text).not.toContain("SELECT");
    const errorId: string = response.body.error.errorId;
    expect(errorId).toMatch(/^[0-9a-f-]{36}$/);
    // ログには、エラーの中身とスタックトレースが出る
    const detail = t.logger.lines.find((line) => line.includes(`errorId=${errorId}`) && line.includes("secret-detail"));
    expect(detail).toContain("at ");
    // 頼みごとのログの行にも、同じエラー番号が付く
    expect(t.logger.lines).toContainEqual(
      expect.stringMatching(new RegExp(`^GET /api/test-errors/boom 500 \\d+ms user=- errorId=${errorId}$`)),
    );
  });

  // ER-05
  it("エラー番号は毎回違う", async () => {
    const first = await request(t.server).get("/api/test-errors/boom");
    const second = await request(t.server).get("/api/test-errors/boom");
    expect(first.body.error.errorId).not.toBe(second.body.error.errorId);
  });

  // ER-06
  it("読めない JSON は 400", async () => {
    const response = await request(t.server)
      .post("/api/test-errors/echo")
      .set("Origin", TEST_ORIGIN)
      .set("Content-Type", "application/json")
      .send("{");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
    expect(response.body.error.errorId).toBeUndefined();
  });

  it("正しい JSON は、そのまま受け取れる", async () => {
    const response = await request(t.server).post("/api/test-errors/echo").set("Origin", TEST_ORIGIN).send({ a: 1 });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ a: 1 });
  });

  // ER-07
  it("NestJS の決まった例外も、同じ形にそろう", async () => {
    const forbidden = await request(t.server).get("/api/test-errors/forbidden");
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toEqual({ error: { code: "FORBIDDEN", message: "この操作はできません" } });
    const notFound = await request(t.server).get("/api/test-errors/not-found");
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({ error: { code: "NOT_FOUND", message: "見つかりません" } });
  });

  // ER-08
  it("使っている部品の名前（X-Powered-By）を出さない", async () => {
    const response = await request(t.server).get("/api/health");
    expect(response.get("X-Powered-By")).toBeUndefined();
  });
});

describe("頼みごとのログ", () => {
  // LG-01
  it("頼みごとに、メソッド・パス・状態・時間・ユーザーを1行で出す", async () => {
    await request(t.server).get("/api/no-such-api");
    expect(t.logger.lines).toContainEqual(expect.stringMatching(/^GET \/api\/no-such-api 404 \d+ms user=-$/));
  });

  // LG-03
  it("Cookie、Authorization、パスの「?」から先をログに出さない", async () => {
    await request(t.server)
      .get("/api/no-such-api?token=secret-token")
      .set("Cookie", "access_token=secret-cookie")
      .set("Authorization", "Bearer secret-bearer");
    const all = t.logger.lines.join("\n");
    expect(all).not.toMatch(/secret-token|secret-cookie|secret-bearer/);
  });

  // LG-05
  it("/api/health の 200 は書かない", async () => {
    const before = t.logger.lines.length;
    await request(t.server).get("/api/health");
    expect(t.logger.lines.slice(before).filter((line) => line.startsWith("GET /api/health"))).toEqual([]);
  });
});

describe("画面の配信", () => {
  // SV-01
  it("一番上を開くと、画面（index.html）が返る", async () => {
    const response = await request(t.server).get("/");
    expect(response.status).toBe(200);
    expect(response.type).toBe("text/html");
    expect(response.text).toContain("見本の画面");
  });

  // SV-02
  it.each(["/events/1", "/me/events"])("画面の中の URL（%s）を直接開いても、画面が返る", async (path) => {
    const response = await request(t.server).get(path);
    expect(response.status).toBe(200);
    expect(response.text).toContain("見本の画面");
  });

  // SV-03
  it("組み立てたファイルは、そのまま返る。長く覚えさせる", async () => {
    const response = await request(t.server).get("/assets/sample.js");
    expect(response.status).toBe(200);
    expect(response.type).toMatch(/javascript/);
    expect(response.text).toContain("見本のスクリプト");
    expect(response.get("Cache-Control")).toContain("immutable");
  });

  // SV-05
  it("画面がないとき（組み立てていないとき）は、何も配らない", async () => {
    const empty = await createTestApp({ frontendDir: `${FIXTURE_FRONTEND_DIR}/no-such-folder` });
    try {
      const response = await request(empty.server).get("/");
      expect(response.status).toBe(404);
    } finally {
      await empty.app.close();
    }
  });
});
