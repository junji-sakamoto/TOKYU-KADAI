// プロフィールの窓口（docs/テスト設計/03_窓口.md 段階1 PR、docs/機能定義書/01_新規登録とログイン.md 4.5、7章）
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;

beforeAll(async () => {
  // 運営者のメールアドレス（PR-05）。環境変数の読み取りで小文字にそろえた形で渡す。登録は大文字まじりで行う
  t = await createTestApp({ env: { OPERATOR_EMAILS: ["ops@example.com"] } });
  prisma = new PrismaService();
});
afterAll(async () => {
  await t.app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});

/** 登録して、Cookie と自分の ID を返す */
async function signup(email: string, displayName = "太郎") {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  return { cookie: cookieHeader(response), id: response.body.id as string };
}

function patchProfile(cookie: string, body: object) {
  return request(t.server).patch("/api/me/profile").set("Origin", TEST_ORIGIN).set("Cookie", cookie).send(body);
}

describe("PATCH /api/me/profile", () => {
  // PR-01
  it("表示名と自己紹介を直せる。/me にも反映される", async () => {
    const { cookie } = await signup("taro@example.com");
    const response = await patchProfile(cookie, { displayName: "花子", bio: "週末に勉強会を開いています" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ displayName: "花子", bio: "週末に勉強会を開いています", email: "taro@example.com" });
    const me = await request(t.server).get("/api/auth/me").set("Cookie", cookie);
    expect(me.body).toMatchObject({ displayName: "花子", bio: "週末に勉強会を開いています" });
  });

  // PR-02
  it.each([
    ["表示名 30文字", { displayName: "あ".repeat(30), bio: "" }],
    ["自己紹介 200文字", { displayName: "太郎", bio: "あ".repeat(200) }],
  ])("入力の境目：%s は通る", async (_label, body) => {
    const { cookie } = await signup("taro@example.com");
    expect((await patchProfile(cookie, body)).status).toBe(200);
  });

  it.each([
    ["表示名 空", { displayName: "", bio: "" }, "displayName"],
    ["表示名 31文字", { displayName: "あ".repeat(31), bio: "" }, "displayName"],
    ["自己紹介 201文字", { displayName: "太郎", bio: "あ".repeat(201) }, "bio"],
  ])("入力の境目：%s は 400", async (_label, body, field) => {
    const { cookie } = await signup("taro@example.com");
    const response = await patchProfile(cookie, body);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(response.body.error.fields)).toEqual([field]);
  });

  it("メールアドレスは、プロフィールの窓口では変えられない（無視する）", async () => {
    const { cookie } = await signup("taro@example.com");
    const response = await patchProfile(cookie, { displayName: "太郎", bio: "", email: "evil@example.com" });
    expect(response.status).toBe(200);
    expect(response.body.email).toBe("taro@example.com");
  });
});

describe("GET /api/users/:id", () => {
  // PR-03
  it("ほかの人のプロフィールに、メールアドレスと運営者かどうかが入らない", async () => {
    const { cookie } = await signup("taro@example.com");
    const other = await signup("hanako@example.com", "花子");
    const response = await request(t.server).get(`/api/users/${other.id}`).set("Cookie", cookie);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: other.id, displayName: "花子", bio: null });
  });

  // PR-04
  it("いない人は 404、ID の形が違えば 400", async () => {
    const { cookie } = await signup("taro@example.com");
    const missing = await request(t.server).get("/api/users/999999").set("Cookie", cookie);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
    for (const id of ["abc", "1.5", "0", "-1", "1".repeat(19)]) {
      const response = await request(t.server).get(`/api/users/${id}`).set("Cookie", cookie);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
    }
  });
});

describe("運営者かどうか", () => {
  // PR-05
  it("OPERATOR_EMAILS の人には isOperator: true が付く（大文字・小文字を区別しない）", async () => {
    const ops = await signup("Ops@Example.com");
    const other = await signup("taro@example.com");
    expect((await request(t.server).get("/api/auth/me").set("Cookie", ops.cookie)).body.isOperator).toBe(true);
    expect((await request(t.server).get("/api/auth/me").set("Cookie", other.cookie)).body.isOperator).toBe(false);
  });
});
