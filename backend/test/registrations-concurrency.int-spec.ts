// 同時の申し込み（docs/テスト設計/07_同時の申し込み.md CC-02〜08、00_方針.md 2.1）。
// 定員1に20人（CC-01）は registrations.repository.int-spec.ts の RR-02 と、窓口の RA-04 で確かめている。
// 同時に届く順番は毎回変わるので、くり返して確かめる。どちらが先でも、数と通知が食い違わないこと
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CAPACITY_TOO_SMALL, EventsRepository, HAS_REGISTRATIONS } from "../src/events/events.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { RegistrationsRepository } from "../src/registrations/registrations.repository.js";
import { truncateAll } from "./support/database.js";
import { insertEvent, insertUser } from "./support/events.js";

/** 2つの操作をぶつける回数 */
const ROUNDS = 20;

let prisma: PrismaService;
let repo: RegistrationsRepository;
let events: EventsRepository;
let organizer: bigint;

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
});

const people = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => insertUser(prisma, `参加者${i}`)));

/**
 * 2つの操作をぶつける。届く順番が片方に偏らないよう、回ごとに、遅らせる側（交互）と長さ（0〜27ミリ秒）を変える
 */
function collide<A, B>(round: number, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const delay = (Math.floor(round / 2) % 10) * 3;
  const after = async <T>(ms: number, action: () => Promise<T>): Promise<T> => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return action();
  };
  return Promise.all([after(round % 2 === 0 ? delay : 0, first), after(round % 2 === 0 ? 0 : delay, second)]);
}

/** イベントの定員・参加者数と、申し込み中の行の数 */
async function state(id: bigint) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id } });
  const rows = await prisma.registration.count({ where: { eventId: id, status: "REGISTERED" } });
  return { status: event.status, capacity: event.capacity, registeredCount: event.registeredCount, rows };
}

describe("同時の申し込み", () => {
  // CC-02
  it("定員5に20人が同時に申し込むと、成功は5件", async () => {
    const users = await people(20);
    const id = await insertEvent(prisma, organizer, { capacity: 5 });
    const results = await Promise.all(users.map((u) => repo.register(id, u, new Date())));
    expect(results.filter((r) => r.kind === "registered")).toHaveLength(5);
    expect(results.filter((r) => r.kind === "rejected")).toHaveLength(15);
    expect(await state(id)).toMatchObject({ registeredCount: 5, rows: 5 });
  });

  // CC-03
  it("同じ人が同時に5回申し込んでも、成功は1件", async () => {
    const [user] = await people(1);
    const id = await insertEvent(prisma, organizer, { capacity: 10 });
    const results = await Promise.all(Array.from({ length: 5 }, () => repo.register(id, user, new Date())));
    expect(results.filter((r) => r.kind === "registered")).toHaveLength(1);
    expect(results.filter((r) => r.kind === "alreadyRegistered")).toHaveLength(4);
    expect(await state(id)).toMatchObject({ registeredCount: 1, rows: 1 });
  });

  // CC-04
  it("残り0席で、1人がキャンセル、別の人が申し込みを同時にしても、止まらず、数が合う", async () => {
    const [leaving, joining] = await people(2);
    for (let round = 0; round < ROUNDS; round++) {
      const id = await insertEvent(prisma, organizer, { capacity: 1 });
      await repo.register(id, leaving, new Date());
      const [canceled, registered] = await collide(
        round,
        () => repo.cancel(id, leaving, new Date()),
        () => repo.register(id, joining, new Date()),
      );
      expect(canceled.kind).toBe("canceled");
      const expected = registered.kind === "registered" ? 1 : 0;
      expect(await state(id)).toMatchObject({ registeredCount: expected, rows: expected });
    }
  });

  // CC-05
  it("定員を減らす操作と申し込みが同時に届くと、どちらかだけが成功する", async () => {
    const [a, b, joining] = await people(3);
    for (let round = 0; round < ROUNDS; round++) {
      const id = await insertEvent(prisma, organizer, { capacity: 3 });
      await repo.register(id, a, new Date());
      await repo.register(id, b, new Date());
      const [updated, registered] = await collide(
        round,
        () => events.update(id, { capacity: 2 }, { startsAtChanged: false, now: new Date() }),
        () => repo.register(id, joining, new Date()),
      );
      const after = await state(id);
      // 申し込めたなら定員は3のまま、申し込めなければ定員は2になる
      const joined = registered.kind === "registered";
      expect(updated === CAPACITY_TOO_SMALL).toBe(joined);
      const n = joined ? 3 : 2;
      expect(after).toMatchObject({ capacity: n, registeredCount: n, rows: n });
    }
  });

  // CC-06
  it("定員1に20人の同時の申し込みを50回くり返しても、毎回、成功は1件", { timeout: 120_000 }, async () => {
    const users = await people(20);
    for (let round = 0; round < 50; round++) {
      const id = await insertEvent(prisma, organizer, { capacity: 1 });
      const results = await Promise.all(users.map((u) => repo.register(id, u, new Date())));
      expect(results.filter((r) => r.kind === "registered"), `${round + 1}回目`).toHaveLength(1);
      expect(await state(id)).toMatchObject({ registeredCount: 1, rows: 1 });
    }
  });
});

describe("主催者の中止・削除と、申し込みが同時", () => {
  // CC-07
  it("中止と同時に申し込めた人には、必ず「中止」の通知も作る。申し込めなければ何も作らない", async () => {
    const [user] = await people(1);
    for (let round = 0; round < ROUNDS; round++) {
      const id = await insertEvent(prisma, organizer);
      const [canceled, registered] = await collide(
        round,
        () => events.cancel(id, new Date()),
        () => repo.register(id, user, new Date()),
      );
      expect(canceled).not.toBeNull();
      const joined = registered.kind === "registered";
      expect(await state(id)).toMatchObject({ status: "CANCELED", registeredCount: joined ? 1 : 0, rows: joined ? 1 : 0 });
      const types = (await prisma.notification.findMany({ where: { eventId: id, userId: user } })).map((n) => n.type);
      expect(types.sort()).toEqual(joined ? ["EVENT_CANCELED", "REGISTRATION_CONFIRMED"] : []);
    }
  });

  // CC-08
  it("削除と申し込みが同時に届くと、どちらかだけが成功する", async () => {
    const [user] = await people(1);
    for (let round = 0; round < ROUNDS; round++) {
      const id = await insertEvent(prisma, organizer);
      const [deleted, registered] = await collide(
        round,
        () => events.delete(id),
        () => repo.register(id, user, new Date()),
      );
      // 申し込めたならイベントは残り、申し込めなければイベントも申し込みの行も残らない
      const joined = registered.kind === "registered";
      expect(deleted).toBe(joined ? HAS_REGISTRATIONS : "ok");
      expect(await prisma.event.count({ where: { id, registeredCount: 1 } })).toBe(joined ? 1 : 0);
      expect(await prisma.event.count({ where: { id } })).toBe(joined ? 1 : 0);
      expect(await prisma.registration.count({ where: { eventId: id } })).toBe(joined ? 1 : 0);
    }
  });
});
