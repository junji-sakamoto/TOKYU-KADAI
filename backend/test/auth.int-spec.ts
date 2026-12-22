// 新規登録とログインの窓口、ログインのガード、送り元の確認
// （docs/テスト設計/03_窓口.md 段階1 AU、GD、OR、docs/機能定義書/01_新規登録とログイン.md）
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants.js";
import { RequestMethod } from "@nestjs/common";
import { ModulesContainer } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { IS_PUBLIC } from "../src/auth/public.decorator.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader, cookieValue, setCookies } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN, testEnv } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;

const SIGNUP = { inviteCode: TEST_INVITE_CODE, email: "taro@example.com", displayName: "太郎", password: "abc12345" };

beforeAll(async () => {
  t = await createTestApp();
  prisma = new PrismaService();
});
afterAll(async () => {
  await t.app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});

/** 許した送り元から POST する */
function post(path: string, cookie?: string) {
  const req = request(t.server).post(path).set("Origin", TEST_ORIGIN);
  return cookie ? req.set("Cookie", cookie) : req;
}

function register(body: object = SIGNUP) {
  return post("/api/auth/register").send(body);
}

describe("POST /api/auth/register", () => {
  // AU-01
  it("登録すると 201 で自分の形と、2つの Cookie が返る", async () => {
    const response = await register();
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.stringMatching(/^\d+$/),
      displayName: "太郎",
      bio: null,
      email: "taro@example.com",
      isOperator: false,
    });
    const cookies = setCookies(response);
    for (const [name, path] of [
      ["access_token", "Path=/;"],
      ["refresh_token", "Path=/api/auth;"],
    ] as const) {
      const line = cookies[name];
      expect(line).toContain(path);
      expect(line).toContain("HttpOnly");
      expect(line).toContain("SameSite=Strict");
      expect(line).toContain("Max-Age=604800");
      expect(line).not.toContain("Secure");
    }
  });

  // AU-02
  it("COOKIE_SECURE=true なら、2つの Cookie に Secure が付く", async () => {
    const secure = await createTestApp({ env: { COOKIE_SECURE: true } });
    try {
      const response = await request(secure.server).post("/api/auth/register").set("Origin", TEST_ORIGIN).send(SIGNUP);
      const cookies = setCookies(response);
      expect(cookies.access_token).toContain("Secure");
      expect(cookies.refresh_token).toContain("Secure");
    } finally {
      await secure.app.close();
    }
  });

  // AU-03
  it("招待コードが違えば、ほかの入力より先に断る（形の違うメールアドレス、登録済みのメールアドレスでも）", async () => {
    await register();
    for (const body of [
      { ...SIGNUP, email: "new@example.com", inviteCode: "wrong" },
      { ...SIGNUP, email: "not-an-email", inviteCode: "wrong" },
      { ...SIGNUP, inviteCode: "wrong" },
    ]) {
      const response = await register(body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("INVITE_CODE_INVALID");
      expect(response.body.error.fields).toEqual({ inviteCode: ["招待コードが違います"] });
    }
  });

  // AU-04
  it("大文字・小文字だけ違うメールアドレスは、登録できない", async () => {
    await register();
    const response = await register({ ...SIGNUP, email: "Taro@Example.com" });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DUPLICATE");
    expect(response.body.error.fields).toEqual({ email: ["このメールアドレスはすでに登録されています"] });
  });

  // AU-05
  it.each([
    ["表示名 1文字", { displayName: " あ " }],
    ["表示名 30文字", { displayName: "あ".repeat(30) }],
    ["パスワード 8文字", { password: "abcd1234" }],
    ["パスワード 72文字", { password: `a1${"b".repeat(70)}` }],
    ["記号まじりのパスワード", { password: "abc123!@#" }],
    ["メールアドレス 255文字", { email: `${"a".repeat(243)}@example.com` }],
  ])("入力の境目：%s は通る", async (_label, change) => {
    expect((await register({ ...SIGNUP, ...change })).status).toBe(201);
  });

  it.each([
    ["表示名 空白だけ", { displayName: "　 " }, "displayName", "表示名を入力してください"],
    ["表示名 31文字", { displayName: "あ".repeat(31) }, "displayName", "表示名は30文字以内で入力してください"],
    ["パスワード 7文字", { password: "abcd123" }, "password", "パスワードは8文字以上、72文字以内で入力してください"],
    ["パスワード 73文字", { password: `a1${"b".repeat(71)}` }, "password", "パスワードは8文字以上、72文字以内で入力してください"],
    ["英字だけのパスワード", { password: "abcdefgh" }, "password", "パスワードには英字と数字を両方含めてください"],
    ["数字だけのパスワード", { password: "12345678" }, "password", "パスワードには英字と数字を両方含めてください"],
    ["全角まじりのパスワード", { password: "abc1234あ" }, "password", "パスワードには半角の英数字と記号だけが使えます"],
    ["メールアドレス 256文字", { email: `${"a".repeat(244)}@example.com` }, "email", "メールアドレスは255文字以内で入力してください"],
    ["メールアドレスの形が違う", { email: "taro.example.com" }, "email", "メールアドレスの形式が正しくありません"],
    ["表示名がない", { displayName: undefined }, "displayName", "表示名を入力してください"],
    ["表示名が数", { displayName: 123 }, "displayName", "文字で入力してください"],
  ])("入力の境目：%s は 400", async (_label, change, field, message) => {
    const response = await register({ ...SIGNUP, ...change });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(response.body.error.fields[field]).toContain(message);
  });

  it("本文が JSON のまとまりでなくても止まらず、招待コードがないので INVITE_CODE_INVALID", async () => {
    const response = await post("/api/auth/register").set("Content-Type", "application/json").send("[1]");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVITE_CODE_INVALID");
  });
});

describe("POST /api/auth/login", () => {
  // AU-07
  it("正しいメールアドレス（大文字まじり）とパスワードで、200 と自分の形と2つの Cookie", async () => {
    await register();
    const response = await post("/api/auth/login").send({ email: "TARO@example.com", password: SIGNUP.password });
    expect(response.status).toBe(200);
    expect(response.body.email).toBe("taro@example.com");
    const cookies = setCookies(response);
    expect(cookies.access_token).toContain("HttpOnly");
    expect(cookies.refresh_token).toContain("Path=/api/auth");
  });

  // AU-08
  it("いないメールアドレスもパスワード違いも、同じ 401。空は 400", async () => {
    await register();
    const wrong = await post("/api/auth/login").send({ email: SIGNUP.email, password: "wrong1234" });
    const none = await post("/api/auth/login").send({ email: "nobody@example.com", password: SIGNUP.password });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(none.body);
    expect(wrong.body.error.code).toBe("LOGIN_FAILED");
    const blank = await post("/api/auth/login").send({ email: "", password: "" });
    expect(blank.status).toBe(400);
    expect(blank.body.error.code).toBe("VALIDATION_FAILED");
  });

  // AU-06
  it("登録・ログイン・/me の返事に、パスワードやハッシュが入らない", async () => {
    const registered = await register();
    const login = await post("/api/auth/login").send({ email: SIGNUP.email, password: SIGNUP.password });
    const me = await request(t.server).get("/api/auth/me").set("Cookie", cookieHeader(login));
    for (const response of [registered, login, me]) {
      expect(response.text).not.toMatch(/password|\$2[aby]\$/i);
    }
  });
});

describe("GET /api/auth/me", () => {
  // AU-09
  it("Cookie なしは AUTH_REQUIRED、正しければ自分、期限切れ・書き換えは TOKEN_EXPIRED", async () => {
    const registered = await register();
    const none = await request(t.server).get("/api/auth/me");
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe("AUTH_REQUIRED");

    const ok = await request(t.server).get("/api/auth/me").set("Cookie", cookieHeader(registered));
    expect(ok.status).toBe(200);
    expect(ok.body.displayName).toBe("太郎");

    const jwt = new JwtService({ secret: testEnv().JWT_SECRET });
    const expired = await jwt.signAsync({ sub: ok.body.id }, { expiresIn: -10 });
    const forged = await new JwtService({ secret: "another-secret-0123456789abcdefghij" }).signAsync({ sub: ok.body.id });
    for (const token of [expired, forged]) {
      const response = await request(t.server).get("/api/auth/me").set("Cookie", `access_token=${token}`);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("TOKEN_EXPIRED");
    }
  });
});

describe("POST /api/auth/refresh", () => {
  // AU-10
  it("出し直すと 204 で、新しい2つの Cookie。新しいアクセストークンで /me が使える", async () => {
    const registered = await register();
    const response = await post("/api/auth/refresh", cookieHeader(registered));
    expect(response.status).toBe(204);
    const before = setCookies(registered);
    const after = setCookies(response);
    expect(cookieValue(after.refresh_token)).not.toBe(cookieValue(before.refresh_token));
    expect(cookieValue(after.access_token)).not.toBe("");
    const me = await request(t.server).get("/api/auth/me").set("Cookie", cookieHeader(response));
    expect(me.status).toBe(200);
  });

  // AU-11
  it("使ったリフレッシュトークンをもう一度使うと、そのログインがすべて切れ、Cookie を消す", async () => {
    const registered = await register();
    const first = await post("/api/auth/refresh", cookieHeader(registered));
    expect(first.status).toBe(204);

    const reused = await post("/api/auth/refresh", cookieHeader(registered));
    expect(reused.status).toBe(401);
    const cleared = setCookies(reused);
    expect(cleared.access_token).toContain("Max-Age=0");
    expect(cleared.refresh_token).toContain("Max-Age=0");

    // 新しい方も、もう使えない
    const next = await post("/api/auth/refresh", cookieHeader(first));
    expect(next.status).toBe(401);
  });

  // AU-12
  it("リフレッシュトークンがなければ 401 で、2つの Cookie を消す", async () => {
    const response = await post("/api/auth/refresh");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
    expect(setCookies(response).access_token).toContain("Max-Age=0");
  });
});

describe("POST /api/auth/logout", () => {
  // AU-13
  it("ログアウトすると、その端末のログインだけが切れる", async () => {
    await register();
    const login = () => post("/api/auth/login").send({ email: SIGNUP.email, password: SIGNUP.password });
    const deviceA = await login();
    const deviceB = await login();

    const logout = await post("/api/auth/logout", cookieHeader(deviceA));
    expect(logout.status).toBe(204);
    expect(setCookies(logout).access_token).toContain("Max-Age=0");
    expect(setCookies(logout).refresh_token).toContain("Max-Age=0");

    expect((await post("/api/auth/refresh", cookieHeader(deviceA))).status).toBe(401);
    expect((await post("/api/auth/refresh", cookieHeader(deviceB))).status).toBe(204);
  });

  // AU-14
  it("アクセストークンが切れていても、Cookie がなくても、ログアウトできる", async () => {
    const registered = await register();
    const refresh = `refresh_token=${cookieValue(setCookies(registered).refresh_token)}`;
    expect((await post("/api/auth/logout", `access_token=expired.token.value; ${refresh}`)).status).toBe(204);
    expect((await post("/api/auth/refresh", refresh)).status).toBe(401);
    expect((await post("/api/auth/logout")).status).toBe(204);
  });
});

describe("ログインのガード", () => {
  // GD-01
  it("ログインなしでは、守られた窓口は使えない", async () => {
    const patch = await request(t.server).patch("/api/me/profile").set("Origin", TEST_ORIGIN).send({ displayName: "x" });
    const get = await request(t.server).get("/api/users/1");
    for (const response of [patch, get]) {
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("AUTH_REQUIRED");
    }
  });

  // GD-02
  it("ログインなしで使える窓口は、決めたものだけ（機能定義書 01 4.6）", () => {
    const routes: string[] = [];
    for (const module of t.app.get(ModulesContainer).values()) {
      for (const wrapper of module.controllers.values()) {
        const controller = wrapper.metatype as (new (...args: never[]) => unknown) | null;
        if (!controller) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? "");
        const classPublic = Reflect.getMetadata(IS_PUBLIC, controller) === true;
        for (const name of Object.getOwnPropertyNames(controller.prototype)) {
          const handler = (controller.prototype as Record<string, unknown>)[name];
          if (typeof handler !== "function") continue;
          const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
          if (path === undefined) continue;
          if (!classPublic && Reflect.getMetadata(IS_PUBLIC, handler) !== true) continue;
          const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
          routes.push(`${method} ${`/api/${base}/${path}`.replace(/\/+/g, "/").replace(/\/$/, "")}`);
        }
      }
    }
    expect(routes.sort()).toEqual([
      "GET /api/health",
      "POST /api/auth/login",
      "POST /api/auth/logout",
      "POST /api/auth/refresh",
      "POST /api/auth/register",
      // リマインダーの窓口は、ログインの代わりに合言葉で守る（段階6。機能定義書 06 4.5）
      "POST /api/internal/reminders",
    ]);
  });
});

describe("送り元の確認（Origin）", () => {
  const LOGIN = { email: SIGNUP.email, password: SIGNUP.password };

  // OR-01
  it("データを変える頼みは、許した送り元からだけ。Origin がなければ断る", async () => {
    await register();
    expect((await request(t.server).post("/api/auth/login").set("Origin", TEST_ORIGIN).send(LOGIN)).status).toBe(200);
    for (const response of [
      await request(t.server).post("/api/auth/login").set("Origin", "https://evil.example").send(LOGIN),
      await request(t.server).post("/api/auth/login").send(LOGIN),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
    }
  });

  // OR-02
  it.each(["http://localhost:5173.evil.example", "http://localhost:5174", "https://localhost:5173", "null"])(
    "似た送り元（%s）は通さない",
    async (origin) => {
      const response = await request(t.server).post("/api/auth/login").set("Origin", origin).send(LOGIN);
      expect(response.status).toBe(403);
    },
  );

  // OR-03
  it("読むだけの頼みは、Origin がなくても通る", async () => {
    expect((await request(t.server).get("/api/health")).status).toBe(200);
    expect((await request(t.server).get("/api/auth/me")).status).toBe(401);
  });

  // OR-04
  it("PATCH も確かめる（ログイン済みでも、Origin がなければ断る）", async () => {
    const registered = await register();
    const response = await request(t.server)
      .patch("/api/me/profile")
      .set("Cookie", cookieHeader(registered))
      .send({ displayName: "花子", bio: "" });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });
});

describe("頼みごとのログ", () => {
  it("ログインしている人の頼みには、ユーザーの ID が出る", async () => {
    const registered = await register();
    await request(t.server).get("/api/auth/me").set("Cookie", cookieHeader(registered));
    expect(t.logger.lines).toContainEqual(
      expect.stringMatching(new RegExp(`^GET /api/auth/me 200 \\d+ms user=${registered.body.id as string}$`)),
    );
  });
});
