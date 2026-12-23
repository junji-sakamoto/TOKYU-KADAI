// カレンダーの窓口（docs/テスト設計/01_リポジトリ.md 段階7 CLR、03_窓口.md 段階7 CLA、docs/機能定義書/07_カレンダー.md、受け入れ条件 AC-7）。
// 日時を決めたいので、イベントと申し込みは直接入れる
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { insertEvent, insertRegistration } from "./support/events.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;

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

type Account = { cookie: string; id: bigint };

async function signup(email: string, displayName: string): Promise<Account> {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  expect(response.status).toBe(201);
  return { cookie: cookieHeader(response), id: BigInt(response.body.id as string) };
}

/** 日本時間の日時 "2027-01-10 00:00" を UTC の時刻にする */
const jst = (local: string) => new Date(`${local.replace(" ", "T")}:00+09:00`);

/** 日本時間の 2027年1月の月の表示（12/27〜2/7 の6週） */
const JANUARY = { from: jst("2026-12-27 00:00").toISOString(), to: jst("2027-02-07 00:00").toISOString() };

type Item = { id: string; title: string; startsAt: string; endsAt: string; status: string; role: string };

async function calendar(who: Account, query: Record<string, string>) {
  const response = await request(t.server).get("/api/calendar").query(query).set("Cookie", who.cookie);
  return response;
}
const titles = (items: Item[]) => items.map((item) => item.title);

let me: Account;
let other: Account;
beforeEach(async () => {
  me = await signup("me@example.com", "自分");
  other = await signup("other@example.com", "ほかの人");
});

/** 期間の中のイベントを入れる。startsAt と endsAt は日本時間 */
function event(organizer: Account, title: string, start: string, end: string, overrides: Record<string, unknown> = {}) {
  const startsAt = jst(start);
  return insertEvent(prisma, organizer.id, { title, startsAt, endsAt: jst(end), deadlineAt: startsAt, ...overrides });
}

describe("ログイン", () => {
  // CLA-01
  it("ログインしていなければ 401", async () => {
    const response = await request(t.server).get("/api/calendar").query(JANUARY);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });
});

describe("すべてのイベント", () => {
  // CLR-01（AC-7-2）
  it("期間に重なるものを開始の早い順に返す。日をまたぐもの、端にかかるものも出る", async () => {
    await event(other, "1月10日0時", "2027-01-10 00:00", "2027-01-10 01:00");
    await event(other, "日をまたぐ", "2027-01-15 23:30", "2027-01-16 00:30");
    await event(other, "前の期間から続く", "2026-12-26 23:00", "2026-12-27 01:00");
    await event(other, "次の期間にかかる", "2027-02-06 23:00", "2027-02-07 01:00");
    // 期間の外（終わりが期間の始まりちょうど、始まりが期間の終わりちょうど）
    await event(other, "前の期間で終わる", "2026-12-26 22:00", "2026-12-27 00:00");
    await event(other, "次の期間に始まる", "2027-02-07 00:00", "2027-02-07 01:00");

    const response = await calendar(me, JANUARY);
    expect(response.status).toBe(200);
    expect(titles(response.body.items)).toEqual(["前の期間から続く", "1月10日0時", "日をまたぐ", "次の期間にかかる"]);
    expect(response.body.items[1]).toEqual({
      id: expect.any(String),
      title: "1月10日0時",
      startsAt: "2027-01-09T15:00:00.000Z",
      endsAt: "2027-01-09T16:00:00.000Z",
      status: "PUBLISHED",
      role: "NONE",
    });
    expect(response.body.truncated).toBe(false);
  });

  // CLR-02
  it("中止と下書きは出さない。自分との関係を付ける", async () => {
    await event(other, "公開中", "2027-01-10 10:00", "2027-01-10 12:00");
    await event(other, "中止", "2027-01-11 10:00", "2027-01-11 12:00", { status: "CANCELED", canceledAt: new Date() });
    await event(other, "ほかの人の下書き", "2027-01-12 10:00", "2027-01-12 12:00", { status: "DRAFT", publishedAt: null });
    await event(me, "自分の下書き", "2027-01-13 10:00", "2027-01-13 12:00", { status: "DRAFT", publishedAt: null });
    await event(me, "自分の公開中", "2027-01-14 10:00", "2027-01-14 12:00");
    const registered = await event(other, "申し込み中", "2027-01-15 10:00", "2027-01-15 12:00");
    await insertRegistration(prisma, registered, me.id);

    const response = await calendar(me, { ...JANUARY, scope: "all" });
    expect(response.body.items.map((item: Item) => [item.title, item.role])).toEqual([
      ["公開中", "NONE"],
      ["自分の公開中", "ORGANIZER"],
      ["申し込み中", "REGISTERED"],
    ]);
  });

  // CLR-03
  it("500件を超えたら、早い順に500件で切り、truncated を返す", async () => {
    const base = jst("2027-01-10 00:00").getTime();
    const data = Array.from({ length: 501 }, (_, i) => {
      const startsAt = new Date(base + i * 60_000);
      return {
        organizerId: other.id,
        categoryId: 1,
        title: `イベント${String(i).padStart(3, "0")}`,
        description: "説明",
        status: "PUBLISHED" as const,
        format: "ONLINE" as const,
        onlineUrl: "https://meet.example.com/room",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3_600_000),
        deadlineAt: startsAt,
        capacity: 10,
        publishedAt: new Date(),
      };
    });
    await prisma.event.createMany({ data });

    const response = await calendar(me, JANUARY);
    expect(response.body.items).toHaveLength(500);
    expect(response.body.items.at(-1).title).toBe("イベント499");
    expect(response.body.truncated).toBe(true);

    // ちょうど500件なら切らない
    await prisma.event.deleteMany({ where: { title: "イベント500" } });
    const exact = await calendar(me, JANUARY);
    expect(exact.body.items).toHaveLength(500);
    expect(exact.body.truncated).toBe(false);
  });
});

describe("自分の予定", () => {
  // CLR-04（AC-7-3）
  it("申し込み中（中止も）と主催するもの（下書き・中止も）だけを返す", async () => {
    await event(other, "申し込んでいない", "2027-01-10 10:00", "2027-01-10 12:00");
    const registered = await event(other, "申し込み中", "2027-01-11 10:00", "2027-01-11 12:00");
    await insertRegistration(prisma, registered, me.id);
    const canceledEvent = await event(other, "申し込んだが中止", "2027-01-12 10:00", "2027-01-12 12:00");
    await insertRegistration(prisma, canceledEvent, me.id);
    await prisma.event.update({ where: { id: canceledEvent }, data: { status: "CANCELED", canceledAt: new Date() } });
    const left = await event(other, "キャンセルした", "2027-01-13 10:00", "2027-01-13 12:00");
    await insertRegistration(prisma, left, me.id);
    await prisma.registration.updateMany({ where: { eventId: left }, data: { status: "CANCELED", canceledAt: new Date() } });
    await event(me, "自分の下書き", "2027-01-14 10:00", "2027-01-14 12:00", { status: "DRAFT", publishedAt: null });
    await event(me, "自分の中止", "2027-01-15 10:00", "2027-01-15 12:00", { status: "CANCELED", canceledAt: new Date() });
    await event(other, "ほかの人の下書き", "2027-01-16 10:00", "2027-01-16 12:00", { status: "DRAFT", publishedAt: null });
    // ほかの人が申し込んだもの
    const others = await event(me, "自分の公開中", "2027-01-17 10:00", "2027-01-17 12:00");
    await insertRegistration(prisma, others, other.id);

    const response = await calendar(me, { ...JANUARY, scope: "mine" });
    expect(response.status).toBe(200);
    expect(response.body.items.map((item: Item) => [item.title, item.status, item.role])).toEqual([
      ["申し込み中", "PUBLISHED", "REGISTERED"],
      ["申し込んだが中止", "CANCELED", "REGISTERED"],
      ["自分の下書き", "DRAFT", "ORGANIZER"],
      ["自分の中止", "CANCELED", "ORGANIZER"],
      ["自分の公開中", "PUBLISHED", "ORGANIZER"],
    ]);

    // ほかの人から見ると、自分の下書きと中止は見えず、自分の申し込みは関係ない
    const fromOther = await calendar(other, { ...JANUARY, scope: "mine" });
    expect(fromOther.body.items.map((item: Item) => [item.title, item.role])).toEqual([
      ["申し込んでいない", "ORGANIZER"],
      ["申し込み中", "ORGANIZER"],
      ["申し込んだが中止", "ORGANIZER"],
      ["キャンセルした", "ORGANIZER"],
      ["ほかの人の下書き", "ORGANIZER"],
      ["自分の公開中", "REGISTERED"],
    ]);
  });
});

describe("期間の指定", () => {
  // CLA-02
  it.each([
    ["期間がない", {}],
    ["43日", { from: JANUARY.from, to: jst("2027-02-08 00:00").toISOString() }],
    ["逆", { from: JANUARY.to, to: JANUARY.from }],
    ["決めた scope でない", { ...JANUARY, scope: "others" }],
  ])("おかしければ 400（%s）", async (_name, query) => {
    const response = await calendar(me, query as Record<string, string>);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });
});
