// 主催者の画面の読み出し（docs/テスト設計/01_リポジトリ.md 段階5 OGR、docs/機能定義書/05_主催者の画面.md 4章、データ設計 4.7）。
// 日本時間の日付の境目は、データベースの AT TIME ZONE で決まるので、本物のデータベースで確かめる。
// 申し込みの行は、created_at と時刻を決めるため直接入れる
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EventsRepository, type OrganizedTab } from "../src/events/events.repository.js";
import { OrganizerRepository } from "../src/organizer/organizer.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent, insertUser } from "./support/events.js";

let prisma: PrismaService;
let events: EventsRepository;
let organizerRepo: OrganizerRepository;
let organizer: bigint;

beforeAll(() => {
  prisma = new PrismaService();
  events = new EventsRepository(prisma);
  organizerRepo = new OrganizerRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  organizer = await insertUser(prisma, "主催者");
});

/** 申し込みの行を、時刻を決めて直接入れる */
async function insertRow(
  eventId: bigint,
  userId: bigint,
  values: { registeredAt: Date; canceledAt?: Date; createdAt?: Date },
): Promise<void> {
  await prisma.registration.create({
    data: {
      eventId,
      userId,
      status: values.canceledAt ? "CANCELED" : "REGISTERED",
      registeredAt: values.registeredAt,
      canceledAt: values.canceledAt ?? null,
      createdAt: values.createdAt ?? values.registeredAt,
    },
  });
}

describe("主催するイベントのタブ", () => {
  /** OGR-01、OGR-02 の場面。返すのは、タブごとに並ぶはずの題名 */
  async function seed(now: Date) {
    const make = (title: string, overrides: Parameters<typeof insertEvent>[2]) =>
      insertEvent(prisma, organizer, { title, ...overrides });
    await make("下書き古", { status: "DRAFT", publishedAt: null, createdAt: hoursFromNow(-48) });
    await make("下書き新", { status: "DRAFT", publishedAt: null, createdAt: hoursFromNow(-1) });
    await make("公開明後日", { startsAt: hoursFromNow(48) });
    // 開催中（始まったが、まだ終わっていない）も公開中に入る
    const started = hoursFromNow(-1);
    await make("公開開催中", { startsAt: started, endsAt: hoursFromNow(1), deadlineAt: started });
    await make("中止", { status: "CANCELED", canceledAt: now });
    // 終わりちょうど（今＝終わり）は終了
    await make("終了", { startsAt: new Date(now.getTime() - 7_200_000), endsAt: now, deadlineAt: new Date(now.getTime() - 7_200_000) });
    // ほかの人のものは出ない
    await insertEvent(prisma, await insertUser(prisma, "ほかの人"), { title: "ほかの人" });
    return {
      draft: ["下書き新", "下書き古"],
      published: ["公開開催中", "公開明後日"],
      canceled: ["中止"],
      ended: ["終了"],
    } satisfies Record<OrganizedTab, string[]>;
  }

  // OGR-01
  it("4つのタブに分け、タブごとの順で並べる", async () => {
    const now = new Date();
    const expected = await seed(now);
    const actual: Record<string, (string | null)[]> = {};
    for (const tab of Object.keys(expected) as OrganizedTab[]) {
      const page = await events.listOrganized(organizer, tab, now, null);
      actual[tab] = [...page.rows.map((r) => r.title), page.next ? "続きあり" : null];
    }
    expect(actual).toEqual(Object.fromEntries(Object.entries(expected).map(([tab, titles]) => [tab, [...titles, null]])));
  });

  // OGR-02
  it("タブごとの件数を1回で数える", async () => {
    const now = new Date();
    await seed(now);
    expect(await events.countOrganized(organizer, now)).toEqual({ draft: 2, published: 2, canceled: 1, ended: 1 });
  });

  // OGR-02
  it("イベントがなければ、どのタブも 0", async () => {
    expect(await events.countOrganized(organizer, new Date())).toEqual({ draft: 0, published: 0, canceled: 0, ended: 0 });
  });

  // OGR-03
  it("20件ずつ。続きの印で残りを読み、同じものが2回出ない", async () => {
    for (let i = 0; i < 21; i++) await insertEvent(prisma, organizer, { title: `公開${i}`, startsAt: hoursFromNow(24 + i) });
    const now = new Date();
    const first = await events.listOrganized(organizer, "published", now, null);
    expect(first.rows).toHaveLength(20);
    expect(first.next).not.toBeNull();
    const second = await events.listOrganized(organizer, "published", now, first.next);
    expect(second.rows.map((r) => r.title)).toEqual(["公開20"]);
    expect(second.next).toBeNull();
  });
});

describe("参加者の一覧", () => {
  // OGR-04
  it("申し込み中は申し込んだ順、キャンセルはキャンセルした順。表示名が付き、メールアドレスはない", async () => {
    const eventId = await insertEvent(prisma, organizer);
    const [a, b, c, d, e] = await Promise.all(["A", "B", "C", "D", "E"].map((n) => insertUser(prisma, n)));
    await insertRow(eventId, b, { registeredAt: hoursFromNow(-2) });
    await insertRow(eventId, a, { registeredAt: hoursFromNow(-3) });
    await insertRow(eventId, c, { registeredAt: hoursFromNow(-1) });
    // 先に申し込んだ人があとでキャンセルした
    await insertRow(eventId, d, { registeredAt: hoursFromNow(-10), canceledAt: hoursFromNow(-1) });
    await insertRow(eventId, e, { registeredAt: hoursFromNow(-5), canceledAt: hoursFromNow(-4) });
    // ほかのイベントの申し込みは出ない
    await insertRow(await insertEvent(prisma, organizer), a, { registeredAt: hoursFromNow(-1) });

    const result = await organizerRepo.participants(eventId);
    expect(result.registered.map((p) => p.user.displayName)).toEqual(["A", "B", "C"]);
    expect(result.canceled.map((p) => p.user.displayName)).toEqual(["E", "D"]);
    expect(Object.keys(result.registered[0].user).sort()).toEqual(["displayName", "id"]);
    expect(await organizerRepo.canceledCount(eventId)).toBe(2);
  });
});

describe("日ごとの申込数", () => {
  // OGR-05
  it("日本時間の日付で、初めて申し込んだ日に数える", async () => {
    const eventId = await insertEvent(prisma, organizer);
    const [a, b, c] = await Promise.all(["A", "B", "C"].map((n) => insertUser(prisma, n)));
    // UTC 14:59:59.999 は日本時間 1/10 23:59、15:00 は日本時間 1/11 0:00
    await insertRow(eventId, a, { registeredAt: new Date("2027-01-10T14:59:59.999Z") });
    await insertRow(eventId, b, { registeredAt: new Date("2027-01-10T15:00:00.000Z") });
    // 1/10 に初めて申し込み、キャンセルして 1/12 にもう一度申し込んだ人は、1/10 に1回だけ
    await insertRow(eventId, c, {
      createdAt: new Date("2027-01-10T01:00:00.000Z"),
      registeredAt: new Date("2027-01-12T01:00:00.000Z"),
    });
    expect([...(await organizerRepo.dailyCounts(eventId))]).toEqual([
      ["2027-01-10", 2],
      ["2027-01-11", 1],
    ]);
  });
});
