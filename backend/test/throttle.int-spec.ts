// 回数の制限（docs/テスト設計/03_窓口.md 段階1 RL、docs/機能定義書/01_新規登録とログイン.md 4.3）。
// 上限は、決めた値（10回）のまま確かめる。テストごとにアプリを作り直し、数えた回数を持ち越さない
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;

beforeEach(async () => {
  t = await createTestApp({ env: { THROTTLE_LOGIN_LIMIT: 10, THROTTLE_REGISTER_LIMIT: 10 } });
});
afterEach(async () => {
  await t.app.close();
});

function login(ip?: string) {
  const req = request(t.server).post("/api/auth/login").set("Origin", TEST_ORIGIN);
  return (ip ? req.set("X-Forwarded-For", ip) : req).send({ email: "nobody@example.com", password: "wrong1234" });
}

describe("回数の制限", () => {
  // RL-01
  it("ログインは1分に10回まで。11回目は 429", async () => {
    for (let i = 0; i < 10; i++) expect((await login()).status).toBe(401);
    const response = await login();
    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      error: { code: "TOO_MANY_REQUESTS", message: "試した回数が多すぎます。しばらくしてからもう一度お試しください" },
    });
  });

  // RL-02
  it("新規登録は1時間に10回まで。11回目は、正しい招待コードでも 429", async () => {
    const register = (inviteCode: string) =>
      request(t.server)
        .post("/api/auth/register")
        .set("Origin", TEST_ORIGIN)
        .send({ inviteCode, email: "taro@example.com", displayName: "太郎", password: "abc12345" });
    for (let i = 0; i < 10; i++) expect((await register("wrong")).status).toBe(400);
    expect((await register(TEST_INVITE_CODE)).status).toBe(429);
  });

  // RL-03
  it("数えるのは、取り次ぎの先の本当の IP アドレスごと", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await login("203.0.113.1")).status).toBe(401);
      expect((await login("203.0.113.2")).status).toBe(401);
    }
    expect((await login("203.0.113.1")).status).toBe(429);
  });

  it("ログインと新規登録は、別々に数える", async () => {
    for (let i = 0; i < 10; i++) await login();
    const register = await request(t.server)
      .post("/api/auth/register")
      .set("Origin", TEST_ORIGIN)
      .send({ inviteCode: "wrong" });
    expect(register.status).toBe(400);
  });

  // RL-05（合言葉で守るので、回数は数えない。機能定義書 06 4.5）
  it("リマインダーの窓口は制限しない", async () => {
    for (let i = 0; i < 20; i++) expect((await request(t.server).post("/api/internal/reminders")).status).toBe(401);
  });

  // RL-04
  it("ほかの窓口は制限しない", async () => {
    for (let i = 0; i < 20; i++) expect((await request(t.server).get("/api/health")).status).toBe(200);
  });
});
