// 申し込みの窓口（docs/テスト設計/03_窓口.md 段階4 RA、docs/機能定義書/04_申し込み.md 7章、受け入れ条件 AC-4-1〜AC-4-8）。
// 段階2・3では申し込みの行を直接入れていた場面も、ここでは窓口で申し込んで作る。
// 締め切りを過ぎたイベントと終わったイベントは窓口から作れないので、直接入れる
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

type Account = { cookie: string; id: string };

async function signup(email: string, displayName = "太郎"): Promise<Account> {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  expect(response.status).toBe(201);
  return { cookie: cookieHeader(response), id: response.body.id as string };
}

const get = (who: Account, path: string) => request(t.server).get(path).set("Cookie", who.cookie);
const send = (who: Account, method: "post" | "delete", path: string, body?: object) =>
  request(t.server)[method](path).set("Origin", TEST_ORIGIN).set("Cookie", who.cookie).send(body);
const register = (who: Account, id: string) => send(who, "post", `/api/events/${id}/registration`);
const cancel = (who: Account, id: string) => send(who, "delete", `/api/events/${id}/registration`);

/** 窓口でイベントを作る。開始は明日 */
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
    capacity: 30,
    publish: true,
    ...overrides,
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

async function counts(id: string) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: BigInt(id) } });
  const registered = await prisma.registration.count({ where: { eventId: BigInt(id), status: "REGISTERED" } });
  const rows = await prisma.registration.count({ where: { eventId: BigInt(id) } });
  return { registeredCount: event.registeredCount, registered, rows };
}

let organizer: Account;
let member: Account;
beforeEach(async () => {
  organizer = await signup("organizer@example.com", "主催者");
  member = await signup("member@example.com", "参加者");
});

describe("ログインと送り元", () => {
  // RA-01
  it.each([
    ["post", "/api/events/1/registration"],
    ["delete", "/api/events/1/registration"],
    ["get", "/api/me/registrations"],
  ] as const)("ログインしていなければ 401（%s %s）", async (method, path) => {
    const response = await request(t.server)[method](path).set("Origin", TEST_ORIGIN);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  // RA-01
  it.each(["post", "delete"] as const)("申し込みとキャンセルは、送り元がなければ 403（%s）", async (method) => {
    const id = await createEvent(organizer);
    const response = await request(t.server)[method](`/api/events/${id}/registration`).set("Cookie", member.cookie);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
    expect(await counts(id)).toEqual({ registeredCount: 0, registered: 0, rows: 0 });
  });
});

describe("申し込みとキャンセル", () => {
  // RA-02（AC-4-1）
  it("申し込むと、残りの席が減り、参加用の URL が見える", async () => {
    const id = await createEvent(organizer);
    const before = await get(member, `/api/events/${id}`);
    expect(before.body.onlineUrl).toBeNull();

    const response = await register(member, id);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      registration: { eventId: id, status: "REGISTERED" },
      registeredCount: 1,
      remainingSeats: 29,
    });
    expect(response.body.registration.id).toMatch(/^\d+$/);

    const detail = await get(member, `/api/events/${id}`);
    expect(detail.body).toMatchObject({ isRegistered: true, remainingSeats: 29, onlineUrl: "https://meet.example.com/room" });
  });

  // RA-03（AC-4-2）
  it("キャンセルすると席が戻り、もう一度申し込める", async () => {
    const id = await createEvent(organizer);
    await register(member, id);
    const canceled = await cancel(member, id);
    expect(canceled.status).toBe(200);
    expect(canceled.body).toEqual({ registeredCount: 0, remainingSeats: 30 });
    const detail = await get(member, `/api/events/${id}`);
    expect(detail.body).toMatchObject({ isRegistered: false, onlineUrl: null, remainingSeats: 30 });

    const again = await register(member, id);
    expect(again.status).toBe(201);
    expect(await counts(id)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
  });

  // RA-04（AC-4-3）
  it("定員1のイベントに20人が同時に申し込んでも、申込が1件だけ", async () => {
    const id = await createEvent(organizer, { capacity: 1 });
    const people: Account[] = [];
    for (let i = 0; i < 20; i++) people.push(await signup(`p${i}@example.com`, `参加者${i}`));
    const responses = await Promise.all(people.map((p) => register(p, id)));
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    const refused = responses.filter((r) => r.status === 409);
    expect(refused).toHaveLength(19);
    expect(new Set(refused.map((r) => r.body.error.code))).toEqual(new Set(["EVENT_FULL"]));
    expect(await counts(id)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
  });

  // RA-05（AC-4-5）
  it("締め切りを過ぎたイベントは「締め切り」と出て、申し込めない", async () => {
    const id = String(
      await insertEvent(prisma, BigInt(organizer.id), { startsAt: hoursFromNow(24), deadlineAt: hoursFromNow(-1) }),
    );
    const detail = await get(member, `/api/events/${id}`);
    expect(detail.body.availability).toBe("CLOSED");
    const list = await get(member, "/api/events");
    expect(list.body.items.find((e: { id: string }) => e.id === id).availability).toBe("CLOSED");

    const response = await register(member, id);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({ code: "DEADLINE_PASSED", message: "申込の締め切りを過ぎました" });
  });

  // RA-06（AC-4-6）
  it("主催者は自分のイベントに申し込めない", async () => {
    const id = await createEvent(organizer);
    const response = await register(organizer, id);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("OWN_EVENT");
    expect(await counts(id)).toEqual({ registeredCount: 0, registered: 0, rows: 0 });
  });

  // RA-07
  it("同じ頼みを2回送っても、数は1回分だけ動く", async () => {
    const id = await createEvent(organizer);
    expect((await register(member, id)).status).toBe(201);
    const second = await register(member, id);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("ALREADY_REGISTERED");
    expect((await counts(id)).registeredCount).toBe(1);

    expect((await cancel(member, id)).status).toBe(200);
    const secondCancel = await cancel(member, id);
    expect(secondCancel.status).toBe(409);
    expect(secondCancel.body.error.code).toBe("NOT_REGISTERED");
    expect((await counts(id)).registeredCount).toBe(0);
  });

  // RA-08
  it("中止のイベントは、申し込みもキャンセルもできない。参加者数は残る", async () => {
    const id = await createEvent(organizer);
    await register(member, id);
    expect((await send(organizer, "post", `/api/events/${id}/cancel`)).status).toBe(200);

    const canceled = await cancel(member, id);
    expect(canceled.status).toBe(409);
    expect(canceled.body.error.code).toBe("EVENT_NOT_OPEN");
    const other = await signup("other@example.com");
    const registered = await register(other, id);
    expect(registered.status).toBe(409);
    expect(registered.body.error.code).toBe("EVENT_NOT_OPEN");
    expect(await counts(id)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
  });

  // RA-08
  it("ほかの人の下書きは、申し込みもキャンセルも見つからない", async () => {
    const id = await createEvent(organizer, { publish: false });
    expect((await register(member, id)).status).toBe(404);
    expect((await cancel(member, id)).status).toBe(404);
  });

  // RA-11
  it("ID の形が違えば 400、ない ID は 404", async () => {
    const bad = await register(member, "abc");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("BAD_REQUEST");
    const missing = await register(member, "999999");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
    expect((await cancel(member, "999999")).status).toBe(404);
  });
});

describe("受付の状態", () => {
  // RA-10（AC-4-8）
  it("残りわずか、満席に、申し込みで変わる。一覧と詳細で同じ", async () => {
    const id = await createEvent(organizer, { capacity: 5 });
    const availability = async () => {
      const detail = await get(member, `/api/events/${id}`);
      const list = await get(member, "/api/events");
      const inList = list.body.items.find((e: { id: string }) => e.id === id);
      expect(inList.availability).toBe(detail.body.availability);
      return detail.body.availability as string;
    };
    expect(await availability()).toBe("OPEN");
    for (let i = 0; i < 4; i++) await register(await signup(`a${i}@example.com`), id);
    expect(await availability()).toBe("FEW_LEFT");
    await register(await signup("last@example.com"), id);
    expect(await availability()).toBe("FULL");
  });
});

describe("自分の参加予定", () => {
  // RA-09（AC-4-7）
  it("これからと過去に分かれ、中止は「中止」。キャンセル済みは出ない", async () => {
    const open = await createEvent(organizer, { title: "これから" });
    const willCancel = await createEvent(organizer, { title: "中止になる" });
    const canceledByMe = await createEvent(organizer, { title: "キャンセルした" });
    await register(member, open);
    await register(member, willCancel);
    await register(member, canceledByMe);
    await cancel(member, canceledByMe);
    await send(organizer, "post", `/api/events/${willCancel}/cancel`);
    // 終わったイベントは窓口から作れないので、直接入れる
    const startsAt = hoursFromNow(-30);
    const ended = await insertEvent(prisma, BigInt(organizer.id), {
      title: "終わった",
      startsAt,
      endsAt: hoursFromNow(-28),
      deadlineAt: startsAt,
    });
    await prisma.registration.create({ data: { eventId: ended, userId: BigInt(member.id), status: "REGISTERED", registeredAt: startsAt } });

    const upcoming = await get(member, "/api/me/registrations?tab=upcoming");
    expect(upcoming.status).toBe(200);
    expect(upcoming.body.items.map((e: { title: string }) => e.title).sort()).toEqual(["これから", "中止になる"]);
    expect(upcoming.body.items.find((e: { id: string }) => e.id === willCancel).availability).toBe("CANCELED");
    expect(upcoming.body.items.every((e: { isRegistered: boolean }) => e.isRegistered)).toBe(true);

    const past = await get(member, "/api/me/registrations?tab=past");
    expect(past.body.items.map((e: { title: string }) => e.title)).toEqual(["終わった"]);
    expect(past.body.nextCursor).toBeNull();

    // tab がなければ「これから」
    const noTab = await get(member, "/api/me/registrations");
    expect(noTab.body.items).toHaveLength(2);

    const bad = await get(member, "/api/me/registrations?tab=abc");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("BAD_REQUEST");
  });
});
