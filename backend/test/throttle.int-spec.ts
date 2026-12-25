// 回数の制限（docs/テスト設計/03_窓口.md 段階1 RL、docs/機能定義書/01_新規登録とログイン.md 4.3）。
// 上限は、決めた値（10回）のまま確かめる。テストごとにアプリを作り直し、数えた回数を持ち越さない
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cookieHeader } from "./support/cookies.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;

beforeEach(async () => {
  t = await createTestApp({ env: { THROTTLE_LOGIN_LIMIT: 10, THROTTLE_REGISTER_LIMIT: 10 } });
});
afterEach(async () => {
  await t.app.close();
});

function login(headers: Record<string, string> = {}) {
  const req = request(t.server).post("/api/auth/login").set("Origin", TEST_ORIGIN);
  return req.set(headers).send({ email: "nobody@example.com", password: "wrong1234" });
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
  it("本番では、Cloudflare が知らせる利用者の IP アドレスごとに数える", async () => {
    await t.app.close();
    t = await createTestApp({ env: { THROTTLE_LOGIN_LIMIT: 10, NODE_ENV: "production" } });
    for (let i = 0; i < 10; i++) {
      expect((await login({ "CF-Connecting-IP": "203.0.113.1" })).status).toBe(401);
      expect((await login({ "CF-Connecting-IP": "203.0.113.2" })).status).toBe(401);
    }
    expect((await login({ "CF-Connecting-IP": "203.0.113.1" })).status).toBe(429);
    expect((await login({ "CF-Connecting-IP": "203.0.113.3" })).status).toBe(401);
  });

  // RL-08
  it("本番で X-Forwarded-For を毎回変えても、制限を避けられない", async () => {
    await t.app.close();
    t = await createTestApp({ env: { THROTTLE_LOGIN_LIMIT: 10, NODE_ENV: "production" } });
    const spoofed = (i: number) => login({ "CF-Connecting-IP": "203.0.113.1", "X-Forwarded-For": `198.51.100.${i}` });
    for (let i = 0; i < 10; i++) expect((await spoofed(i)).status).toBe(401);
    expect((await spoofed(10)).status).toBe(429);
  });

  // RL-09
  it("本番でなければ、送られてきた見出しは信じない", async () => {
    const spoofed = (i: number) => login({ "CF-Connecting-IP": `203.0.113.${i}`, "X-Forwarded-For": `198.51.100.${i}` });
    for (let i = 0; i < 10; i++) expect((await spoofed(i)).status).toBe(401);
    expect((await spoofed(10)).status).toBe(429);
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

describe("やり取りの回数の制限（ログインしている人ごと。機能定義書 08 4.5）", () => {
  async function signup(): Promise<string> {
    const response = await request(t.server)
      .post("/api/auth/register")
      .set("Origin", TEST_ORIGIN)
      .send({
        inviteCode: TEST_INVITE_CODE,
        email: `limit-${Math.random().toString(36).slice(2)}@example.com`,
        displayName: "太郎",
        password: "abc12345",
      });
    expect(response.status).toBe(201);
    return cookieHeader(response);
  }

  // RL-06 ないイベント・問い合わせに送っても数える。5回までは 400 か 404、6回目は 429
  it.each([
    ["質問", "/api/events/999999/questions"],
    ["お知らせ", "/api/events/999999/announcements"],
    ["問い合わせ", "/api/inquiries"],
    ["返信", "/api/inquiries/999999/replies"],
    ["アンケート", "/api/events/999999/feedback"],
  ])("%sは5回まで。6回目は 429。ほかの人は数えられない", async (_label, path) => {
    const [taro, hanako] = [await signup(), await signup()];
    const post = (cookie: string) => request(t.server).post(path).set("Origin", TEST_ORIGIN).set("Cookie", cookie).send({});
    for (let i = 0; i < 5; i++) expect([400, 404]).toContain((await post(taro)).status);
    const blocked = await post(taro);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "送った回数が多すぎます。しばらくしてからもう一度お試しください",
    });
    // 同じ IP アドレスでも、別の人は送れる
    expect([400, 404]).toContain((await post(hanako)).status);
  });
});
