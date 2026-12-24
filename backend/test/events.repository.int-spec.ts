// イベントの読み書き（docs/テスト設計/01_リポジトリ.md 段階2 EVR、DB-08、docs/データ設計.md 2.4〜2.8、4章）。
// CHECK 制約は、サーバーの処理を通さずに直接入れて確かめる（最後の守りなので）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CAPACITY_TOO_SMALL, EventsRepository, HAS_REGISTRATIONS, NOT_OPEN } from "../src/events/events.repository.js";
import type { EventSearch } from "../src/events/search.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent, insertRegistration, insertUser } from "./support/events.js";

let prisma: PrismaService;
let repo: EventsRepository;
let organizer: bigint;

beforeAll(() => {
  prisma = new PrismaService();
  repo = new EventsRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  organizer = await insertUser(prisma, "主催者");
});

const HOUR = 3_600_000;
const MINUTE = 60_000;

/** 条件なし（段階2の一覧と同じ） */
const NO_SEARCH: EventSearch = { words: [], tags: [], available: false, past: false, order: "start" };

describe("カテゴリ", () => {
  // DB-08
  it("マイグレーションで入れた8つが、決めた順に並ぶ（テストで表を空にしても残る）", async () => {
    const rows = await repo.categories();
    expect(rows.map((c) => c.slug)).toEqual(["programming", "web", "data-ai", "infra", "design", "career", "business", "other"]);
    expect(rows[0].name).toBe("プログラミング");
  });
});

describe("CHECK 制約", () => {
  // EVR-01
  it.each([1, 1000])("定員 %i は入る", async (capacity) => {
    await expect(insertEvent(prisma, organizer, { capacity })).resolves.toBeDefined();
  });

  it.each([0, 1001])("定員 %i は入らない", async (capacity) => {
    await expect(insertEvent(prisma, organizer, { capacity })).rejects.toThrow(/events_capacity_check/);
  });

  // EVR-02
  it("参加者数は定員を超えられない", async () => {
    const id = await insertEvent(prisma, organizer, { capacity: 2 });
    await expect(prisma.event.update({ where: { id }, data: { registeredCount: 2 } })).resolves.toBeDefined();
    await expect(prisma.event.update({ where: { id }, data: { registeredCount: 3 } })).rejects.toThrow(/events_registered_count_check/);
    await expect(prisma.event.update({ where: { id }, data: { registeredCount: -1 } })).rejects.toThrow(/events_registered_count_check/);
  });

  // EVR-03
  /** 開始から length ミリ秒で終わるイベントを入れる */
  const withLength = (length: number) => {
    const startsAt = hoursFromNow(24);
    return insertEvent(prisma, organizer, { startsAt, endsAt: new Date(startsAt.getTime() + length), deadlineAt: startsAt });
  };

  it("期間：7日ちょうどは入る", async () => {
    await expect(withLength(7 * 24 * HOUR)).resolves.toBeDefined();
  });

  it.each([
    ["終了＝開始", 0, /events_ends_after_starts_check/],
    ["7日と1分", 7 * 24 * HOUR + MINUTE, /events_period_check/],
  ])("期間：%s は入らない", async (_label, length, constraint) => {
    await expect(withLength(length)).rejects.toThrow(constraint);
  });

  // EVR-04
  it("締め切りは開始と同じまで", async () => {
    const startsAt = hoursFromNow(24);
    await expect(insertEvent(prisma, organizer, { startsAt, deadlineAt: startsAt })).resolves.toBeDefined();
    await expect(
      insertEvent(prisma, organizer, { startsAt, deadlineAt: new Date(startsAt.getTime() + MINUTE) }),
    ).rejects.toThrow(/events_deadline_check/);
  });

  // EVR-05
  it.each([
    ["会場の形で会場が空", { format: "VENUE" as const, venue: null }, /events_venue_check/],
    ["オンラインの形で URL が空", { format: "ONLINE" as const, venue: null, onlineUrl: null }, /events_online_url_check/],
    ["中止なのに中止の日時が空", { status: "CANCELED" as const, canceledAt: null }, /events_canceled_at_check/],
    ["中止でないのに中止の日時がある", { canceledAt: new Date() }, /events_canceled_at_check/],
    ["公開中なのに公開の日時が空", { publishedAt: null }, /events_published_at_check/],
  ])("%s の行は入らない", async (_label, overrides, constraint) => {
    await expect(insertEvent(prisma, organizer, overrides)).rejects.toThrow(constraint);
  });

  // EVR-12
  it("1人1イベントに申し込みの行は1行だけ", async () => {
    const id = await insertEvent(prisma, organizer);
    const user = await insertUser(prisma, "参加者");
    await insertRegistration(prisma, id, user);
    await expect(insertRegistration(prisma, id, user)).rejects.toThrow(/Unique constraint/);
  });
});

describe("日時", () => {
  // EVR-06（TZ-04、AC-2-3）
  it("日本時間の 2027年1月10日 10:00 は、UTC で 01:00 として入り、読み直しても同じ", async () => {
    const startsAt = new Date("2027-01-10T01:00:00.000Z");
    const id = await insertEvent(prisma, organizer, { startsAt });
    const rows = await prisma.$queryRaw<{ text: string }[]>`
      SELECT starts_at::text AS text FROM events WHERE id = ${id}`;
    expect(rows[0].text).toBe("2027-01-10 01:00:00+00");
    expect((await repo.findById(id))?.startsAt.toISOString()).toBe("2027-01-10T01:00:00.000Z");
  });
});

describe("直す・消す", () => {
  // EVR-07
  it("定員を今の参加者数より少なくできない。同じなら直る", async () => {
    const id = await insertEvent(prisma, organizer);
    for (const name of ["a", "b", "c"]) await insertRegistration(prisma, id, await insertUser(prisma, name));
    expect(await repo.update(id, { capacity: 2 }, { startsAtChanged: false, now: new Date() })).toBe(CAPACITY_TOO_SMALL);
    expect((await repo.findById(id))?.capacity).toBe(10);
    expect(await repo.update(id, { capacity: 3 }, { startsAtChanged: false, now: new Date() })).toEqual({ kind: "ok", notifications: [] });
    expect((await repo.findById(id))?.capacity).toBe(3);
  });

  // EVR-08
  it("申し込み中の人がいれば消せない。0人なら、タグとキャンセル済みの申し込みと一緒に消える", async () => {
    const id = await insertEvent(prisma, organizer);
    const user = await insertUser(prisma, "参加者");
    await insertRegistration(prisma, id, user);
    expect(await repo.delete(id)).toBe(HAS_REGISTRATIONS);
    expect(await repo.findById(id)).not.toBeNull();

    // キャンセルして0人にする（段階4のキャンセルと同じ結果）
    await prisma.registration.updateMany({ where: { eventId: id }, data: { status: "CANCELED", canceledAt: new Date() } });
    await prisma.event.update({ where: { id }, data: { registeredCount: 0 } });
    await repo.update(id, { tags: ["react"] }, { startsAtChanged: false, now: new Date() });

    expect(await repo.delete(id)).toBe("ok");
    expect(await repo.findById(id)).toBeNull();
    expect(await prisma.registration.count()).toBe(0);
    expect(await prisma.eventTag.count()).toBe(0);
    expect(await prisma.tag.count()).toBe(1);
  });

  // EVR-11
  it("タグはなければ作り、付け直すと前のつながりが消える。使わなくなったタグも残す", async () => {
    const startsAt = hoursFromNow(24);
    const id = await repo.create({
      organizerId: organizer,
      title: "題",
      description: "説明",
      categoryId: 1,
      tags: ["react", "初心者"],
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      deadlineAt: startsAt,
      format: "VENUE",
      venue: "会場",
      onlineUrl: null,
      capacity: 10,
      status: "PUBLISHED",
      publishedAt: new Date(),
    });
    await repo.update(id, { tags: ["react", "vite"] }, { startsAtChanged: false, now: new Date() });
    expect((await repo.findById(id))?.tags.map((t) => t.tag.name)).toEqual(["react", "vite"]);
    expect((await prisma.tag.findMany({ orderBy: { name: "asc" } })).map((t) => t.name)).toEqual(["react", "vite", "初心者"]);
  });

  // EVR-14
  it("開始の日時を変えたときだけ、リマインダーを送った印を空に戻す", async () => {
    const id = await insertEvent(prisma, organizer);
    await insertRegistration(prisma, id, await insertUser(prisma, "参加者"));
    await prisma.registration.updateMany({ data: { reminderSentAt: new Date() } });

    await repo.update(id, { title: "新しい題" }, { startsAtChanged: false, now: new Date() });
    expect((await prisma.registration.findFirst())?.reminderSentAt).not.toBeNull();

    const startsAt = hoursFromNow(48);
    await repo.update(id, { startsAt, endsAt: new Date(startsAt.getTime() + HOUR), deadlineAt: startsAt }, { startsAtChanged: true, now: new Date() });
    expect((await prisma.registration.findFirst())?.reminderSentAt).toBeNull();
  });

  // EVR-15（Claude のレビューの指摘）
  it("中止・開始済みのイベントは、確かめたあとでも書き換えない", async () => {
    const canceled = await insertEvent(prisma, organizer, { status: "CANCELED", canceledAt: new Date() });
    const started = await insertEvent(prisma, organizer, { startsAt: hoursFromNow(-1) });
    for (const id of [canceled, started]) {
      expect(await repo.update(id, { title: "書き換え" }, { startsAtChanged: false, now: new Date() })).toBe(NOT_OPEN);
      expect(await repo.update(id, { capacity: 20 }, { startsAtChanged: false, now: new Date() })).toBe(NOT_OPEN);
      expect((await repo.findById(id))?.title).toBe("React 入門");
    }
    // 下書きは、開始が過ぎていても直せる（EVS-18）
    const draft = await insertEvent(prisma, organizer, { status: "DRAFT", publishedAt: null, startsAt: hoursFromNow(-1) });
    expect(await repo.update(draft, { title: "直した" }, { startsAtChanged: false, now: new Date() })).toEqual({ kind: "ok", notifications: [] });
    expect((await repo.findById(draft))?.title).toBe("直した");
  });
});

describe("中止・公開・削除の条件", () => {
  // EVR-16（機能定義書 02 4.6）
  it("中止は、公開中で始まる前だけ。下書き、中止済み、開始ちょうどは何も変えない", async () => {
    const now = new Date();
    const draft = await insertEvent(prisma, organizer, { status: "DRAFT", publishedAt: null });
    const canceled = await insertEvent(prisma, organizer, { status: "CANCELED", canceledAt: hoursFromNow(-1) });
    const starting = await insertEvent(prisma, organizer, { startsAt: now });
    for (const id of [draft, canceled, starting]) {
      const before = await repo.findById(id);
      expect(await repo.cancel(id, now)).toBeNull();
      expect(await repo.findById(id)).toEqual(before);
    }
    const soon = await insertEvent(prisma, organizer, { startsAt: new Date(now.getTime() + 1) });
    expect(await repo.cancel(soon, now)).toEqual([]);
    expect(await repo.findById(soon)).toMatchObject({ status: "CANCELED", canceledAt: now });
  });

  // EVR-17（機能定義書 02 4.5）
  it("同時に2回公開しても、公開するのは1回だけ", async () => {
    const id = await insertEvent(prisma, organizer, { status: "DRAFT", publishedAt: null });
    const results = await Promise.all([repo.publish(id, new Date()), repo.publish(id, new Date())]);
    expect(results.sort()).toEqual([false, true]);
  });

  // EVR-18（機能定義書 02 4.7）
  it("イベントを消すと、その通知も消える。ほかのイベントの通知は残る", async () => {
    const user = await insertUser(prisma, "参加者");
    const removed = await insertEvent(prisma, organizer);
    const kept = await insertEvent(prisma, organizer);
    for (const eventId of [removed, kept]) {
      await prisma.notification.create({ data: { userId: user, eventId, type: "EVENT_UPDATED", eventTitle: "題" } });
    }
    expect(await repo.delete(removed)).toBe("ok");
    expect((await prisma.notification.findMany()).map((n) => n.eventId)).toEqual([kept]);
  });
});

describe("一覧", () => {
  // EVR-09
  it("公開中を開始の早い順に20件ずつ。開始が同じものは ID の順で、同じものが2回出ない", async () => {
    const sameStart = hoursFromNow(5);
    const ids: bigint[] = [];
    for (let i = 0; i < 19; i++) ids.push(await insertEvent(prisma, organizer, { startsAt: hoursFromNow(10 + i) }));
    // 開始が同じ2件（ID の順になる）
    ids.unshift(await insertEvent(prisma, organizer, { startsAt: sameStart }));
    ids.splice(1, 0, await insertEvent(prisma, organizer, { startsAt: sameStart }));

    const now = new Date();
    const first = await repo.listPublished(now, NO_SEARCH, null);
    expect(first.rows).toHaveLength(20);
    expect(first.next).not.toBeNull();
    const second = await repo.listPublished(now, NO_SEARCH, first.next);
    expect(second.rows).toHaveLength(1);
    expect(second.next).toBeNull();
    expect([...first.rows, ...second.rows].map((r) => r.id)).toEqual(ids);
  });

  // EVR-10
  it("下書き、中止、終わったものは出ない。終了の1分前のものは出る", async () => {
    await insertEvent(prisma, organizer, { status: "DRAFT", publishedAt: null });
    await insertEvent(prisma, organizer, { status: "CANCELED", canceledAt: new Date() });
    const past = hoursFromNow(-3);
    await insertEvent(prisma, organizer, { startsAt: past, endsAt: hoursFromNow(-1), deadlineAt: past });
    const ongoing = await insertEvent(prisma, organizer, {
      startsAt: past,
      endsAt: new Date(Date.now() + MINUTE),
      deadlineAt: past,
    });
    const { rows } = await repo.listPublished(new Date(), NO_SEARCH, null);
    expect(rows.map((r) => r.id)).toEqual([ongoing]);
  });

  it("申し込んでいるかは、渡した ID の中で、申し込み中のものだけ", async () => {
    const a = await insertEvent(prisma, organizer);
    const b = await insertEvent(prisma, organizer);
    const user = await insertUser(prisma, "参加者");
    await insertRegistration(prisma, a, user);
    await insertRegistration(prisma, b, user);
    await prisma.registration.updateMany({ where: { eventId: b }, data: { status: "CANCELED", canceledAt: new Date() } });
    expect([...(await repo.registeredEventIds(user, [a, b]))]).toEqual([a]);
  });
});

describe("タグの候補", () => {
  // EVR-13
  it("その文字で始まり、公開中のイベントに使われているものを、多い順に10件まで", async () => {
    const tagged = async (tags: string[], status: "PUBLISHED" | "DRAFT" = "PUBLISHED") => {
      const id = await insertEvent(prisma, organizer, status === "DRAFT" ? { status, publishedAt: null } : {});
      await repo.update(id, { tags }, { startsAtChanged: false, now: new Date() });
    };
    for (let i = 0; i < 3; i++) await tagged(["react"]);
    await tagged(["redux"]);
    await tagged(["remix"], "DRAFT");
    expect(await repo.suggestTags("re")).toEqual(["react", "redux"]);

    for (let i = 0; i < 3; i++) await tagged([`t${i}a`, `t${i}b`, `t${i}c`, `t${i}d`]);
    expect(await repo.suggestTags("t")).toHaveLength(10);
  });

  it("% と _ は文字として扱う", async () => {
    const id = await insertEvent(prisma, organizer);
    await repo.update(id, { tags: ["a_b", "axb"] }, { startsAtChanged: false, now: new Date() });
    expect(await repo.suggestTags("a_")).toEqual(["a_b"]);
    expect(await repo.suggestTags("%")).toEqual([]);
  });
});

describe("探す（段階3）", () => {
  const search = (patch: Partial<EventSearch>): EventSearch => ({ ...NO_SEARCH, ...patch });
  const idsOf = async (patch: Partial<EventSearch>) =>
    (await repo.listPublished(new Date(), search(patch), null)).rows.map((r) => r.id);
  const withTags = async (tags: string[], overrides: Parameters<typeof insertEvent>[2] = {}) => {
    const id = await insertEvent(prisma, organizer, overrides);
    await repo.update(id, { tags }, { startsAtChanged: false, now: new Date() });
    return id;
  };

  // SR-01
  it("キーワードは、言葉ごとにタイトルか説明に含み、すべての言葉を含むもの（大文字と小文字は区別しない）", async () => {
    const a = await insertEvent(prisma, organizer, { title: "React 入門", startsAt: hoursFromNow(10) });
    await insertEvent(prisma, organizer, { title: "React 応用", startsAt: hoursFromNow(11) });
    const c = await insertEvent(prisma, organizer, { title: "REACT", description: "はじめての入門", startsAt: hoursFromNow(12) });
    expect(await idsOf({ words: ["react", "入門"] })).toEqual([a, c]);
  });

  // SR-02
  it("キーワードの % _ \\ は文字として扱う", async () => {
    const percent = await insertEvent(prisma, organizer, { title: "100%", startsAt: hoursFromNow(10) });
    await insertEvent(prisma, organizer, { title: "100 点", startsAt: hoursFromNow(11) });
    const underscore = await insertEvent(prisma, organizer, { title: "a_b", startsAt: hoursFromNow(12) });
    await insertEvent(prisma, organizer, { title: "axb", startsAt: hoursFromNow(13) });
    const backslash = await insertEvent(prisma, organizer, { title: "C:\\temp", startsAt: hoursFromNow(14) });
    expect(await idsOf({ words: ["%"] })).toEqual([percent]);
    expect(await idsOf({ words: ["_"] })).toEqual([underscore]);
    expect(await idsOf({ words: ["\\"] })).toEqual([backslash]);
  });

  // SR-03
  it("カテゴリ、タグ、開催形式で絞り込む。タグはすべて持つもの。知らないカテゴリは0件", async () => {
    const both = await withTags(["react", "初心者"], { startsAt: hoursFromNow(10) });
    const reactOnly = await withTags(["react"], { startsAt: hoursFromNow(11) });
    const web = await withTags(["react", "初心者"], { categoryId: 2, startsAt: hoursFromNow(12) });
    const online = await withTags(["react", "初心者"], {
      format: "ONLINE",
      venue: null,
      onlineUrl: "https://meet.example.com/a",
      startsAt: hoursFromNow(13),
    });
    expect(await idsOf({ tags: ["react"] })).toEqual([both, reactOnly, web, online]);
    expect(await idsOf({ tags: ["react", "初心者"] })).toEqual([both, web, online]);
    expect(await idsOf({ tags: ["react", "初心者"], category: "programming" })).toEqual([both, online]);
    expect(await idsOf({ tags: ["react", "初心者"], category: "programming", format: "ONLINE" })).toEqual([online]);
    expect(await idsOf({ category: "web" })).toEqual([web]);
    expect(await idsOf({ category: "nothing" })).toEqual([]);
  });

  // SR-04
  it("空きありは、席が残っていて締め切り前のもの", async () => {
    const now = new Date();
    const startsAt = hoursFromNow(24);
    const open = await insertEvent(prisma, organizer, { capacity: 2, registeredCount: 1, deadlineAt: new Date(now.getTime() + MINUTE), startsAt });
    await insertEvent(prisma, organizer, { capacity: 2, registeredCount: 2, deadlineAt: new Date(now.getTime() + MINUTE), startsAt });
    await insertEvent(prisma, organizer, { capacity: 2, registeredCount: 1, deadlineAt: now, startsAt });
    const { rows } = await repo.listPublished(now, search({ available: true }), null);
    expect(rows.map((r) => r.id)).toEqual([open]);
  });

  // SR-05
  it("日付の範囲の境目（1月10日〜1月10日、日本時間）", async () => {
    const at = (iso: string) => {
      const startsAt = new Date(iso);
      return insertEvent(prisma, organizer, { startsAt, endsAt: new Date(startsAt.getTime() + HOUR), deadlineAt: startsAt });
    };
    // テストを流す日によらず「これから」になるよう、遠い先の年で作る
    await at("2099-01-09T14:59:00.000Z"); // 1/9 23:59（日本時間）
    const first = await at("2099-01-09T15:00:00.000Z"); // 1/10 0:00
    const last = await at("2099-01-10T14:59:00.000Z"); // 1/10 23:59
    await at("2099-01-10T15:00:00.000Z"); // 1/11 0:00
    expect(
      await idsOf({ startsFrom: new Date("2099-01-09T15:00:00.000Z"), startsBefore: new Date("2099-01-10T15:00:00.000Z") }),
    ).toEqual([first, last]);
  });

  // SR-06
  it.each(["start", "new", "popular"] as const)("並べ替え %s で、続きの印をたどっても重複も抜けもない", async (order) => {
    const sameStart = hoursFromNow(5);
    const ids: bigint[] = [];
    for (let i = 0; i < 25; i++) {
      ids.push(
        await insertEvent(prisma, organizer, {
          // 開始と参加者数が同じものを、わざと混ぜる
          startsAt: i % 5 === 0 ? sameStart : hoursFromNow(10 + i),
          registeredCount: i % 3,
        }),
      );
    }
    // 作った日時も同じものを混ぜる
    await prisma.event.updateMany({ where: { id: { in: ids.slice(0, 4) } }, data: { createdAt: new Date("2026-12-01T00:00:00.000Z") } });

    const now = new Date();
    const first = await repo.listPublished(now, search({ order }), null);
    expect(first.rows).toHaveLength(20);
    expect(first.next).not.toBeNull();
    const second = await repo.listPublished(now, search({ order }), first.next);
    expect(second.next).toBeNull();
    const seen = [...first.rows, ...second.rows];
    expect(seen.map((r) => r.id).sort()).toEqual([...ids].sort());

    // データベースの並びが、決めた順番どおりか
    const key = (r: (typeof seen)[number]) =>
      order === "start" ? [r.startsAt.getTime(), r.id] : order === "new" ? [-r.createdAt.getTime(), -r.id] : [-r.registeredCount, -r.id];
    const sorted = [...seen].sort((x, y) => {
      const [a1, a2] = key(x);
      const [b1, b2] = key(y);
      return Number(a1) - Number(b1) || (a2 < b2 ? -1 : a2 > b2 ? 1 : 0);
    });
    expect(seen.map((r) => r.id)).toEqual(sorted.map((r) => r.id));
  });

  // SR-07
  it("過去のイベントは、終わった公開中を、開始の新しい順に", async () => {
    const ended = (h: number, overrides: Parameters<typeof insertEvent>[2] = {}) => {
      const startsAt = hoursFromNow(h);
      return insertEvent(prisma, organizer, { startsAt, endsAt: hoursFromNow(h + 1), deadlineAt: startsAt, ...overrides });
    };
    const older = await ended(-48);
    const newer = await ended(-5);
    await insertEvent(prisma, organizer);
    await ended(-10, { status: "CANCELED", canceledAt: hoursFromNow(-20) });
    await ended(-10, { status: "DRAFT", publishedAt: null });
    expect(await idsOf({ past: true, order: "past" })).toEqual([newer, older]);
  });

  // SR-08
  it("キーワードの索引（pg_trgm の GIN）がある", async () => {
    const extensions = await prisma.$queryRaw<{ extname: string }[]>`SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(extensions).toHaveLength(1);
    const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'events' AND indexdef LIKE '%gin_trgm_ops%' ORDER BY indexname`;
    expect(indexes.map((i) => i.indexname)).toEqual(["events_description_trgm_idx", "events_title_trgm_idx"]);
  });
});
