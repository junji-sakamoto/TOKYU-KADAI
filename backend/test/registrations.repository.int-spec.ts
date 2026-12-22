// 申し込みの読み書き（docs/テスト設計/01_リポジトリ.md 段階4 RR、docs/データ設計.md 4.2、4.3、機能定義書 04 4.3）。
// **同時の申し込みで定員を超えないこと** は、本物のデータベースでしか確かめられないので、ここで確かめる。
// 同時に送るときは Promise.all で一度に呼ぶ（Prisma はつなぐ口を複数持つので、本当に同時に UPDATE が届く）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EventsRepository } from "../src/events/events.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { REJECTED, RegistrationsRepository } from "../src/registrations/registrations.repository.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent, insertUser } from "./support/events.js";

let prisma: PrismaService;
let repo: RegistrationsRepository;
let events: EventsRepository;
let organizer: bigint;
let user: bigint;

beforeAll(() => {
  prisma = new PrismaService();
  repo = new RegistrationsRepository(prisma);
  events = new EventsRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  organizer = await insertUser(prisma, "主催者");
  user = await insertUser(prisma, "参加者");
});

/** 参加者数と、申し込み中の行の数 */
async function counts(eventId: bigint) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const registered = await prisma.registration.count({ where: { eventId, status: "REGISTERED" } });
  const rows = await prisma.registration.count({ where: { eventId } });
  return { registeredCount: event.registeredCount, registered, rows };
}

describe("申し込む", () => {
  // RR-01
  it("申し込むと、参加者数が1増え、申し込み中の行ができる", async () => {
    const eventId = await insertEvent(prisma, organizer);
    const now = new Date();
    const result = await repo.register(eventId, user, now);
    expect(result).toMatchObject({ kind: "registered", registeredCount: 1, capacity: 10 });
    expect(await counts(eventId)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
    const row = await prisma.registration.findFirstOrThrow({ where: { eventId, userId: user } });
    expect(row.registeredAt.getTime()).toBe(now.getTime());
    expect(row.canceledAt).toBeNull();
  });

  // RR-02（AC-4-3）
  it("定員1のイベントに20人が同時に申し込んでも、成功は1件（3回くり返す）", async () => {
    const users = await Promise.all(Array.from({ length: 20 }, (_, i) => insertUser(prisma, `参加者${i}`)));
    for (let round = 0; round < 3; round++) {
      const eventId = await insertEvent(prisma, organizer, { capacity: 1 });
      const results = await Promise.all(users.map((u) => repo.register(eventId, u, new Date())));
      expect(results.filter((r) => r.kind === "registered")).toHaveLength(1);
      expect(results.filter((r) => r.kind === "rejected")).toHaveLength(19);
      expect(await counts(eventId)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
    }
  });

  // RR-03
  it("同じ人が同時に2回申し込んでも、1回分だけ", async () => {
    const eventId = await insertEvent(prisma, organizer);
    const results = await Promise.all([repo.register(eventId, user, new Date()), repo.register(eventId, user, new Date())]);
    expect(results.map((r) => r.kind).sort()).toEqual(["alreadyRegistered", "registered"]);
    expect(await counts(eventId)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
  });

  // RR-04
  it.each<[string, (now: Date) => Parameters<typeof insertEvent>[2], "user" | "organizer"]>([
    ["満席", () => ({ capacity: 1, registeredCount: 1 }), "user"],
    ["締め切りちょうど", (now) => ({ deadlineAt: now }), "user"],
    ["主催者自身", () => ({}), "organizer"],
    ["下書き", () => ({ status: "DRAFT", publishedAt: null }), "user"],
    ["中止", (now) => ({ status: "CANCELED", canceledAt: now }), "user"],
  ])("条件に合わないときは、何も変えない：%s", async (_, overrides, who) => {
    const now = new Date();
    const eventId = await insertEvent(prisma, organizer, overrides(now));
    const before = await counts(eventId);
    expect(await repo.register(eventId, who === "user" ? user : organizer, now)).toEqual(REJECTED);
    expect(await counts(eventId)).toEqual(before);
  });
});

describe("キャンセルする", () => {
  // RR-05
  it("キャンセルすると、参加者数が1減り、行がキャンセルになる", async () => {
    const eventId = await insertEvent(prisma, organizer);
    await repo.register(eventId, user, new Date());
    const now = new Date();
    expect(await repo.cancel(eventId, user, now)).toMatchObject({ kind: "canceled", registeredCount: 0, capacity: 10 });
    expect(await counts(eventId)).toEqual({ registeredCount: 0, registered: 0, rows: 1 });
    const row = await prisma.registration.findFirstOrThrow({ where: { eventId, userId: user } });
    expect(row.status).toBe("CANCELED");
    expect(row.canceledAt?.getTime()).toBe(now.getTime());
  });

  // RR-06
  it("キャンセルしたあと、もう一度申し込める。行は増えない", async () => {
    const eventId = await insertEvent(prisma, organizer);
    await repo.register(eventId, user, new Date());
    await repo.cancel(eventId, user, new Date());
    expect(await repo.register(eventId, user, new Date())).toMatchObject({ kind: "registered", registeredCount: 1 });
    expect(await counts(eventId)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });
    const row = await prisma.registration.findFirstOrThrow({ where: { eventId, userId: user } });
    expect(row.status).toBe("REGISTERED");
    expect(row.canceledAt).toBeNull();
  });

  // RR-07
  it("キャンセルできないときは、理由を返し、何も変えない", async () => {
    const now = new Date();
    expect(await repo.cancel(999_999n, user, now)).toEqual({ kind: "refused", reason: "notFound" });

    const canceled = await insertEvent(prisma, organizer);
    await repo.register(canceled, user, now);
    await prisma.event.update({ where: { id: canceled }, data: { status: "CANCELED", canceledAt: now } });
    expect(await repo.cancel(canceled, user, now)).toEqual({ kind: "refused", reason: "eventCanceled" });
    expect(await counts(canceled)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });

    // 開始ちょうど（今＝開始）は、始まった側
    const startsAt = hoursFromNow(1);
    const starting = await insertEvent(prisma, organizer, { startsAt, deadlineAt: hoursFromNow(0.5) });
    await repo.register(starting, user, now);
    expect(await repo.cancel(starting, user, startsAt)).toEqual({ kind: "refused", reason: "started" });
    expect(await counts(starting)).toEqual({ registeredCount: 1, registered: 1, rows: 1 });

    const other = await insertEvent(prisma, organizer);
    expect(await repo.cancel(other, user, now)).toEqual({ kind: "refused", reason: "notRegistered" });
    expect(await counts(other)).toEqual({ registeredCount: 0, registered: 0, rows: 0 });
  });

  // RR-08
  it("同じ人の申し込みとキャンセルが同時に来ても、止まらず、数が合う", async () => {
    const eventId = await insertEvent(prisma, organizer);
    await repo.register(eventId, user, new Date());
    const calls = Array.from({ length: 10 }, () => [repo.cancel(eventId, user, new Date()), repo.register(eventId, user, new Date())]).flat();
    // デッドロックのエラーが出れば、ここで落ちる
    await Promise.all(calls);
    const after = await counts(eventId);
    expect(after.registeredCount).toBe(after.registered);
    expect(after.rows).toBe(1);
  });
});

describe("自分の参加予定", () => {
  const HOUR = 3_600_000;

  // RR-09
  it("これから（中止も、開催中も）と過去（中止を除く）に分け、キャンセル済みとほかの人の分は出さない", async () => {
    const now = new Date();
    const at = (h: number) => new Date(now.getTime() + h * HOUR);
    /** 申し込み中の行を直接入れる（終わったイベントには窓口から申し込めないため） */
    const registered = async (overrides: Parameters<typeof insertEvent>[2], who = user, status: "REGISTERED" | "CANCELED" = "REGISTERED") => {
      const id = await insertEvent(prisma, organizer, overrides);
      await prisma.registration.create({
        data: { eventId: id, userId: who, status, registeredAt: now, canceledAt: status === "CANCELED" ? now : null },
      });
      return id;
    };
    const soon = await registered({ startsAt: at(24), endsAt: at(26), deadlineAt: at(24) });
    const later = await registered({ startsAt: at(48), endsAt: at(50), deadlineAt: at(48) });
    const canceledEvent = await registered({ startsAt: at(30), endsAt: at(32), deadlineAt: at(30), status: "CANCELED", canceledAt: now });
    const ongoing = await registered({ startsAt: at(-1), endsAt: at(1), deadlineAt: at(-1) });
    const ended1 = await registered({ startsAt: at(-50), endsAt: at(-48), deadlineAt: at(-50) });
    const ended2 = await registered({ startsAt: at(-26), endsAt: at(-24), deadlineAt: at(-26) });
    await registered({ startsAt: at(-30), endsAt: at(-28), deadlineAt: at(-30), status: "CANCELED", canceledAt: at(-40) });
    await registered({ startsAt: at(10), endsAt: at(12), deadlineAt: at(10) }, user, "CANCELED");
    const someone = await insertUser(prisma, "ほかの人");
    await registered({ startsAt: at(5), endsAt: at(7), deadlineAt: at(5) }, someone);

    const upcoming = await events.listRegistered(user, false, now, null);
    expect(upcoming.rows.map((r) => r.id)).toEqual([ongoing, soon, canceledEvent, later]);
    const past = await events.listRegistered(user, true, now, null);
    expect(past.rows.map((r) => r.id)).toEqual([ended2, ended1]);
  });

  // RR-10
  it("自分の参加予定も20件ずつ", async () => {
    const ids: bigint[] = [];
    for (let i = 0; i < 21; i++) {
      const startsAt = hoursFromNow(24 + i);
      const id = await insertEvent(prisma, organizer, { startsAt, deadlineAt: startsAt });
      await repo.register(id, user, new Date());
      ids.push(id);
    }
    const first = await events.listRegistered(user, false, new Date(), null);
    expect(first.rows).toHaveLength(20);
    expect(first.next).not.toBeNull();
    const second = await events.listRegistered(user, false, new Date(), first.next);
    expect(second.rows.map((r) => r.id)).toEqual([ids[20]]);
    expect(second.next).toBeNull();
  });
});

describe("通知の行（段階6）", () => {
  // RR-11（機能定義書 04 4.1、06 4.4）
  it("申し込むと、同じトランザクションで本人と主催者の通知の行を作る", async () => {
    const eventId = await insertEvent(prisma, organizer);
    const result = await repo.register(eventId, user, new Date());
    expect(result.kind === "registered" && result.notifications.map((n) => [n.type, n.userId])).toEqual([
      ["REGISTRATION_CONFIRMED", user],
      ["NEW_REGISTRATION", organizer],
    ]);
    const rows = await prisma.notification.findMany({ orderBy: { id: "asc" } });
    expect(rows.map((n) => [n.type, n.actorId, n.eventTitle])).toEqual([
      ["REGISTRATION_CONFIRMED", null, "React 入門"],
      ["NEW_REGISTRATION", user, "React 入門"],
    ]);
  });

  // RR-12 取り消したときは、通知の行も残らない
  it("申し込めなかったとき（すでに申し込み中、満席）は、通知の行を作らない", async () => {
    const eventId = await insertEvent(prisma, organizer, { capacity: 2 });
    await repo.register(eventId, user, new Date());
    await repo.register(eventId, await insertUser(prisma, "2人目"), new Date());
    const before = await prisma.notification.count();
    // 席がもうないので、すでに申し込み中の人も、ほかの人も申し込めない（足し算の UPDATE で止まる）
    expect(await repo.register(eventId, user, new Date())).toBe(REJECTED);
    expect(await repo.register(eventId, await insertUser(prisma, "3人目"), new Date())).toBe(REJECTED);
    // 席があっても、すでに申し込み中なら取り消す（行を作ったあとのロールバック）
    const roomy = await insertEvent(prisma, organizer, { capacity: 5 });
    await repo.register(roomy, user, new Date());
    const before2 = await prisma.notification.count();
    expect((await repo.register(roomy, user, new Date())).kind).toBe("alreadyRegistered");
    expect(await prisma.notification.count()).toBe(before2);
    expect(before2 - before).toBe(2);
  });

  // RR-13
  it("キャンセルすると主催者に通知の行を作り、キャンセルできなければ作らない", async () => {
    const eventId = await insertEvent(prisma, organizer);
    await repo.register(eventId, user, new Date());
    const result = await repo.cancel(eventId, user, new Date());
    expect(result.kind === "canceled" && result.notifications.map((n) => [n.type, n.userId])).toEqual([
      ["REGISTRATION_CANCELED", organizer],
    ]);
    const before = await prisma.notification.count();
    expect((await repo.cancel(eventId, user, new Date())).kind).toBe("refused");
    expect(await prisma.notification.count()).toBe(before);
  });
});
