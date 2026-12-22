// 主催者の画面の窓口（docs/テスト設計/03_窓口.md 段階5 OGA、docs/機能定義書/05_主催者の画面.md 7章、受け入れ条件 AC-5-1〜AC-5-5）。
// 申し込みは窓口で作る。終わったイベントと、申し込んだ日・公開した日をずらすときだけ直接入れる
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DAY_MS, jstDateKey } from "../src/common/jst.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent } from "./support/events.js";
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

type Account = { cookie: string; id: string; email: string };

async function signup(email: string, displayName = "太郎"): Promise<Account> {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  expect(response.status).toBe(201);
  return { cookie: cookieHeader(response), id: response.body.id as string, email };
}

const get = (who: Account, path: string) => request(t.server).get(path).set("Cookie", who.cookie);
const send = (who: Account, method: "post" | "delete", path: string, body?: object) =>
  request(t.server)[method](path).set("Origin", TEST_ORIGIN).set("Cookie", who.cookie).send(body);
const register = (who: Account, id: string) => send(who, "post", `/api/events/${id}/registration`);
const cancel = (who: Account, id: string) => send(who, "delete", `/api/events/${id}/registration`);

/** 窓口でイベントを作る。開始は明日。publish: false なら下書き */
async function createEvent(who: Account, overrides: Record<string, unknown> = {}): Promise<string> {
  const startsAt = hoursFromNow(24);
  const response = await send(who, "post", "/api/events", {
    title: "React 入門ハンズオン",
    description: "説明",
    categoryId: 1,
    tags: [],
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
    deadlineAt: null,
    format: "ONLINE",
    venue: null,
    onlineUrl: "https://meet.example.com/room",
    capacity: 10,
    publish: true,
    ...overrides,
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

let organizer: Account;
let member: Account;
beforeEach(async () => {
  organizer = await signup("organizer@example.com", "主催者");
  member = await signup("member@example.com", "参加者");
});

const WINDOWS = ["participants", "participants.csv", "stats"] as const;

describe("ログイン", () => {
  // OGA-01
  it.each(["/api/me/events", ...WINDOWS.map((w) => `/api/events/1/${w}`)])("ログインしていなければ 401（%s）", async (path) => {
    const response = await request(t.server).get(path);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });
});

describe("主催するイベント", () => {
  // OGA-02（AC-5-1）
  it("タブに分かれ、件数とともに返る", async () => {
    const draft = await createEvent(organizer, { title: "下書き", publish: false });
    const published = await createEvent(organizer, { title: "公開中" });
    const canceled = await createEvent(organizer, { title: "中止" });
    expect((await send(organizer, "post", `/api/events/${canceled}/cancel`)).status).toBe(200);
    const endedStart = hoursFromNow(-3);
    const ended = await insertEvent(prisma, BigInt(organizer.id), {
      title: "終了",
      startsAt: endedStart,
      endsAt: hoursFromNow(-1),
      deadlineAt: endedStart,
    });
    // ほかの人のイベントは出ない
    await createEvent(member, { title: "ほかの人" });

    const expected = { draft, published, canceled, ended: String(ended) };
    const actual: Record<string, unknown> = {};
    for (const tab of Object.keys(expected)) {
      const response = await get(organizer, `/api/me/events?tab=${tab}`);
      const { items, counts, nextCursor } = response.body as { items: { id: string }[]; counts: unknown; nextCursor: unknown };
      actual[tab] = { status: response.status, ids: items.map((e) => e.id), counts, nextCursor };
    }
    const counts = { draft: 1, published: 1, canceled: 1, ended: 1 };
    expect(actual).toEqual(
      Object.fromEntries(Object.entries(expected).map(([tab, id]) => [tab, { status: 200, ids: [id], counts, nextCursor: null }])),
    );
    // tab がなければ公開中
    const response = await get(organizer, "/api/me/events");
    expect(response.body.items.map((e: { id: string }) => e.id)).toEqual([published]);
  });

  // OGA-02
  it("決めたタブでなければ 400", async () => {
    const response = await get(organizer, "/api/me/events?tab=abc");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });
});

describe("参加者、CSV、数字", () => {
  let eventId: string;
  let others: Account[];
  beforeEach(async () => {
    eventId = await createEvent(organizer);
    others = [await signup("formula@example.com", "=1+1"), await signup("hanako@example.com", "花子")];
  });

  // OGA-03（AC-5-2）
  it("参加者とキャンセルした人が、表示名と日時で返る。メールアドレスは返さない", async () => {
    for (const who of [member, ...others]) expect((await register(who, eventId)).status).toBe(201);
    expect((await cancel(others[1], eventId)).status).toBe(200);

    const response = await get(organizer, `/api/events/${eventId}/participants`);
    expect(response.status).toBe(200);
    expect(response.body.registered.map((p: { user: { displayName: string } }) => p.user.displayName)).toEqual([
      "参加者",
      "=1+1",
    ]);
    expect(response.body.canceled).toEqual([
      {
        user: { id: others[1].id, displayName: "花子" },
        registeredAt: expect.stringMatching(/Z$/),
        canceledAt: expect.stringMatching(/Z$/),
      },
    ]);
    expect(Object.keys(response.body.registered[0]).sort()).toEqual(["canceledAt", "registeredAt", "user"]);
    for (const who of [member, ...others]) expect(response.text).not.toContain(who.email);
  });

  // OGA-04（AC-5-3）
  it("CSV は、ファイルとして返り、先頭が BOM で、式が動かない", async () => {
    expect((await register(others[0], eventId)).status).toBe(201);
    const response = await get(organizer, `/api/events/${eventId}/participants.csv`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(response.headers["content-disposition"]).toBe(`attachment; filename="participants-${eventId}.csv"`);
    expect(response.headers["cache-control"]).toBe("no-store");
    const bytes = response.body as Buffer;
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = bytes.subarray(3).toString("utf8").split("\r\n");
    expect(lines[0]).toBe("表示名,状態,申し込んだ日時,キャンセルした日時");
    expect(lines[1]).toMatch(/^'=1\+1,申し込み中,\d{4}\/\d{2}\/\d{2} \d{2}:\d{2},$/);
    expect(bytes.toString("utf8")).not.toContain("formula@example.com");
  });

  // OGA-05（AC-5-4）
  it("数字とグラフの値が、データと合う", async () => {
    for (const who of [member, ...others]) expect((await register(who, eventId)).status).toBe(201);
    expect((await cancel(others[1], eventId)).status).toBe(200);
    // 公開した日を1日前にし、1人目が申し込んだ日も1日前にずらす
    const yesterday = new Date(Date.now() - DAY_MS);
    await prisma.event.update({ where: { id: BigInt(eventId) }, data: { publishedAt: yesterday } });
    await prisma.registration.updateMany({
      where: { eventId: BigInt(eventId), userId: BigInt(member.id) },
      data: { createdAt: yesterday },
    });

    const response = await get(organizer, `/api/events/${eventId}/stats`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      registeredCount: 2,
      canceledCount: 1,
      capacity: 10,
      fillRate: 20,
      daily: [
        { date: jstDateKey(yesterday), count: 1 },
        { date: jstDateKey(new Date()), count: 2 },
      ],
    });
  });
});

describe("主催者でない人", () => {
  // OGA-06（AC-5-5）
  it.each(WINDOWS)("申し込んだ参加者も、関係ない人も、公開中のイベントの %s を見られない", async (w) => {
    const eventId = await createEvent(organizer);
    expect((await register(member, eventId)).status).toBe(201);
    const stranger = await signup("stranger@example.com", "通りすがり");
    for (const who of [member, stranger]) {
      const response = await get(who, `/api/events/${eventId}/${w}`);
      expect(response.status).toBe(403);
      expect(response.headers["content-type"]).toMatch(/^application\/json/);
      expect(response.headers["content-disposition"]).toBeUndefined();
      expect(response.body.error).toMatchObject({ code: "FORBIDDEN", message: "この操作は主催者だけができます" });
    }
  });

  // OGA-06
  it.each(WINDOWS)("ほかの人の下書きの %s は 404", async (w) => {
    const draft = await createEvent(organizer, { publish: false });
    const response = await get(member, `/api/events/${draft}/${w}`);
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});

describe("ID の形", () => {
  // OGA-07
  it.each(WINDOWS)("%s：形が違えば 400、ない ID は 404", async (w) => {
    expect((await get(organizer, `/api/events/abc/${w}`)).status).toBe(400);
    expect((await get(organizer, `/api/events/999999/${w}`)).status).toBe(404);
  });
});
