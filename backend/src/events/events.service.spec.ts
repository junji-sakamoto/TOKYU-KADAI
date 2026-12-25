// イベント（docs/テスト設計/02_サービス.md 段階2 EVS、docs/機能定義書/02_イベント.md 4章）。
// リポジトリをまねにして、判断だけを確かめる。「今」は vi.setSystemTime で決める
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { UsersRepository } from "../users/users.repository.js";
import { CAPACITY_TOO_SMALL, type EventRow, type EventsRepository, HAS_REGISTRATIONS, NOT_OPEN } from "./events.repository.js";
import { encodeCursor } from "./cursor.js";
import { EventsService } from "./events.service.js";

const NOW = new Date("2027-01-01T00:00:00.000Z");
const ORGANIZER = 1n;
const OTHER = 2n;
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const COUNTS = { draft: 1, published: 2, canceled: 0, ended: 3 };

function row(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 10n,
    organizerId: ORGANIZER,
    categoryId: 1,
    title: "React 入門",
    description: "説明",
    status: "PUBLISHED",
    format: "ONLINE",
    venue: null,
    onlineUrl: "https://meet.example.com/abc",
    startsAt: hours(24),
    endsAt: hours(26),
    deadlineAt: hours(24),
    capacity: 10,
    registeredCount: 0,
    publishedAt: NOW,
    canceledAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    organizer: { id: ORGANIZER, displayName: "主催者" },
    category: { id: 1, slug: "programming", name: "プログラミング", sortOrder: 1 },
    tags: [{ tag: { name: "react" } }],
    _count: { questions: 0 },
    ...overrides,
  };
}

const body = {
  title: "React 入門",
  description: "説明",
  categoryId: 1,
  tags: [],
  startsAt: hours(24).toISOString(),
  endsAt: hours(26).toISOString(),
  deadlineAt: null,
  format: "VENUE",
  venue: "会場",
  onlineUrl: null,
  capacity: 10,
  publish: false,
};

type Repo = { [K in keyof EventsRepository]: Mock<EventsRepository[K]> };
let repo: Repo;
let users: { findById: Mock<UsersRepository["findById"]> };
let service: EventsService;
let notifications: { deliver: Mock<NotificationsService["deliver"]> };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  repo = {
    categories: vi.fn<EventsRepository["categories"]>(),
    categoryExists: vi.fn<EventsRepository["categoryExists"]>().mockResolvedValue(true),
    findById: vi.fn<EventsRepository["findById"]>().mockResolvedValue(row()),
    create: vi.fn<EventsRepository["create"]>().mockResolvedValue(10n),
    update: vi.fn<EventsRepository["update"]>().mockResolvedValue({ kind: "ok", notifications: [] }),
    publish: vi.fn<EventsRepository["publish"]>().mockResolvedValue(true),
    cancel: vi.fn<EventsRepository["cancel"]>().mockResolvedValue([]),
    delete: vi.fn<EventsRepository["delete"]>().mockResolvedValue("ok"),
    listPublished: vi.fn<EventsRepository["listPublished"]>().mockResolvedValue({ rows: [], next: null }),
    listPublishedByOrganizer: vi.fn<EventsRepository["listPublishedByOrganizer"]>().mockResolvedValue({ rows: [], next: null }),
    listRegistered: vi.fn<EventsRepository["listRegistered"]>().mockResolvedValue({ rows: [], next: null }),
    listOrganized: vi.fn<EventsRepository["listOrganized"]>().mockResolvedValue({ rows: [], next: null }),
    countOrganized: vi.fn<EventsRepository["countOrganized"]>().mockResolvedValue(COUNTS),
    registeredEventIds: vi.fn<EventsRepository["registeredEventIds"]>().mockResolvedValue(new Set()),
    feedbackSentEventIds: vi.fn<EventsRepository["feedbackSentEventIds"]>().mockResolvedValue(new Set()),
    suggestTags: vi.fn<EventsRepository["suggestTags"]>().mockResolvedValue([]),
  };
  users = {
    findById: vi.fn<UsersRepository["findById"]>().mockResolvedValue({
      id: ORGANIZER,
      email: "o@example.com",
      passwordHash: "x",
      displayName: "主催者",
      bio: null,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  };
  notifications = { deliver: vi.fn<NotificationsService["deliver"]>().mockResolvedValue(0) };
  service = new EventsService(
    repo as unknown as EventsRepository,
    users as unknown as UsersRepository,
    notifications as unknown as NotificationsService,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

/** ApiError の status、code、fields を取り出す */
async function failure(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  const { status, code, fields } = error as ApiError;
  return { status, code, fields };
}

describe("作る", () => {
  // EVS-01
  it("作った人が主催者になる。本文の organizerId は使わない", async () => {
    await service.create(ORGANIZER, { ...body, organizerId: "999" });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ organizerId: ORGANIZER, status: "DRAFT", publishedAt: null }));
  });

  it("publish が true なら、公開中で作り、公開した日時を今にする", async () => {
    await service.create(ORGANIZER, { ...body, publish: true });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ status: "PUBLISHED", publishedAt: NOW }));
  });

  // EVS-02
  it("開始が今ちょうどなら作れない。1分後なら作れる", async () => {
    const startsAtNow = { ...body, startsAt: NOW.toISOString(), endsAt: hours(1).toISOString() };
    expect(await failure(service.create(ORGANIZER, startsAtNow))).toEqual({
      status: 400,
      code: "VALIDATION_FAILED",
      fields: { startsAt: ["開始の日時は、今より後にしてください"] },
    });
    const oneMinuteLater = { ...startsAtNow, startsAt: new Date(NOW.getTime() + 60_000).toISOString() };
    await expect(service.create(ORGANIZER, oneMinuteLater)).resolves.toBeDefined();
  });

  // EVS-03
  it("締め切りが空なら、開始の日時にする", async () => {
    await service.create(ORGANIZER, body);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ deadlineAt: hours(24) }));
  });

  // EVS-04
  it("ないカテゴリは選べない", async () => {
    repo.categoryExists.mockResolvedValue(false);
    expect(await failure(service.create(ORGANIZER, { ...body, categoryId: 99 }))).toMatchObject({
      status: 400,
      fields: { categoryId: ["カテゴリを選んでください"] },
    });
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe("見る", () => {
  // EVS-05
  it("ほかの人の下書きは 404", async () => {
    repo.findById.mockResolvedValue(row({ status: "DRAFT", publishedAt: null }));
    expect(await failure(service.get(OTHER, 10n))).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it.each([
    ["自分の下書き", row({ status: "DRAFT", publishedAt: null }), ORGANIZER],
    ["ほかの人の公開中", row(), OTHER],
    ["ほかの人の中止", row({ status: "CANCELED", canceledAt: NOW }), OTHER],
  ])("%s は見られる", async (_label, event, viewer) => {
    repo.findById.mockResolvedValue(event);
    await expect(service.get(viewer, 10n)).resolves.toMatchObject({ id: "10" });
  });

  it("ないイベントは 404", async () => {
    repo.findById.mockResolvedValue(null);
    expect(await failure(service.get(OTHER, 10n))).toMatchObject({ status: 404 });
  });

  // EVS-06
  it.each([
    ["主催者", ORGANIZER, false, "https://meet.example.com/abc"],
    ["申し込み中", OTHER, true, "https://meet.example.com/abc"],
    ["申し込んでいない（キャンセル済みも含む）", OTHER, false, null],
  ])("参加用の URL：%s", async (_label, viewer, registered, expected) => {
    repo.registeredEventIds.mockResolvedValue(new Set(registered ? [10n] : []));
    const view = await service.get(viewer, 10n);
    expect(view.onlineUrl).toBe(expected);
    expect(view.isRegistered).toBe(registered);
    expect(view.isOrganizer).toBe(viewer === ORGANIZER);
  });
});

describe("主催者だけの操作", () => {
  // EVS-07
  it.each([
    ["直す", () => service.update(OTHER, 10n, { title: "乗っ取り" })],
    ["公開", () => service.publish(OTHER, 10n)],
    ["中止", () => service.cancel(OTHER, 10n)],
    ["削除", () => service.remove(OTHER, 10n)],
  ])("主催者でない人は「%s」ができない", async (_label, action) => {
    expect(await failure(action())).toEqual({ status: 403, code: "FORBIDDEN", fields: undefined });
    for (const write of [repo.update, repo.publish, repo.cancel, repo.delete]) expect(write).not.toHaveBeenCalled();
  });
});

describe("直す", () => {
  // EVS-08
  it.each([
    ["開始＝今", row({ startsAt: NOW, deadlineAt: NOW })],
    ["中止", row({ status: "CANCELED", canceledAt: NOW })],
  ])("%s のイベントは直せない", async (_label, event) => {
    repo.findById.mockResolvedValue(event);
    expect(await failure(service.update(ORGANIZER, 10n, { title: "新しい題" }))).toMatchObject({
      status: 409,
      code: "EVENT_NOT_OPEN",
    });
  });

  // EVS-18（Claude のレビューの指摘）
  it("開始が過ぎた下書きは直せる（直してから公開する）", async () => {
    repo.findById.mockResolvedValue(row({ status: "DRAFT", publishedAt: null, startsAt: hours(-1), endsAt: hours(1), deadlineAt: hours(-1) }));
    const later = hours(48);
    await service.update(ORGANIZER, 10n, { startsAt: later.toISOString(), endsAt: hours(50).toISOString() });
    expect(repo.update).toHaveBeenCalledWith(
      10n,
      { startsAt: later, endsAt: hours(50), deadlineAt: later },
      // 下書きには申し込みがないので、知らせない
      { startsAtChanged: true, notifyRegistrants: false, now: expect.any(Date) },
    );
  });

  // EVS-09
  it("開始だけを変えて終了より後になったら、終了の欄のエラー", async () => {
    expect(await failure(service.update(ORGANIZER, 10n, { startsAt: hours(27).toISOString() }))).toMatchObject({
      status: 400,
      fields: { endsAt: ["終了の日時は、開始より後にしてください"] },
    });
  });

  it("変えた項目だけを保存し、開始を変えたことを知らせる。締め切りが空だったものは開始に合わせる", async () => {
    await service.update(ORGANIZER, 10n, { startsAt: hours(25).toISOString() });
    expect(repo.update).toHaveBeenCalledWith(10n, { startsAt: hours(25), deadlineAt: hours(25) }, { startsAtChanged: true, notifyRegistrants: true, now: expect.any(Date) });
  });

  it("タイトルだけなら、開始は変えたことにしない", async () => {
    await service.update(ORGANIZER, 10n, { title: "新しい題" });
    expect(repo.update).toHaveBeenCalledWith(10n, { title: "新しい題" }, { startsAtChanged: false, notifyRegistrants: false, now: expect.any(Date) });
  });

  // EVS-19（段階6。機能定義書 06 4.4）
  it.each<[string, Record<string, unknown>, boolean]>([
    ["終了の日時", { endsAt: "2027-01-02T03:00:00.000Z" }, true],
    ["開催形式と会場", { format: "VENUE", venue: "渋谷", onlineUrl: null }, true],
    ["参加用の URL", { onlineUrl: "https://meet.example.com/new" }, true],
    ["説明", { description: "新しい説明" }, false],
    ["定員", { capacity: 50 }, false],
    ["締め切り", { deadlineAt: "2027-01-01T12:00:00.000Z" }, false],
    ["同じ URL を送った（変わっていない）", { onlineUrl: "https://meet.example.com/abc" }, false],
  ])("公開中で %s を変えたら、申し込み中の人に知らせるか：%s", async (_label, patch, expected) => {
    await service.update(ORGANIZER, 10n, patch);
    expect(repo.update.mock.calls[0][2]).toMatchObject({ notifyRegistrants: expected });
  });

  // EVS-19
  it("直した通知は、COMMIT のあとに送る", async () => {
    const created = [{ id: 7n, userId: OTHER, eventId: 10n, type: "EVENT_UPDATED" as const }];
    repo.update.mockResolvedValue({ kind: "ok", notifications: created });
    await service.update(ORGANIZER, 10n, { endsAt: hours(27).toISOString() });
    expect(notifications.deliver).toHaveBeenCalledWith(created);
  });

  // EVS-10
  it("公開中のイベントの開始は、過去にできない", async () => {
    expect(
      await failure(service.update(ORGANIZER, 10n, { startsAt: hours(-1).toISOString(), deadlineAt: null })),
    ).toMatchObject({ status: 400, fields: { startsAt: ["開始の日時は、今より後にしてください"] } });
  });

  it("下書きなら、開始を過去にしても保存できる（公開するときに確かめる）", async () => {
    repo.findById.mockResolvedValue(row({ status: "DRAFT", publishedAt: null }));
    await expect(service.update(ORGANIZER, 10n, { startsAt: hours(-1).toISOString() })).resolves.toBeDefined();
  });

  // EVS-11
  it("定員を今の参加者数より少なくできない", async () => {
    repo.findById.mockResolvedValue(row({ registeredCount: 3 }));
    const message = "定員は、今の参加者数（3人）より少なくできません";
    expect(await failure(service.update(ORGANIZER, 10n, { capacity: 2 }))).toEqual({
      status: 409,
      code: "CAPACITY_TOO_SMALL",
      fields: { capacity: [message] },
    });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("確かめたあとに申し込みが増えても、条件付きの UPDATE の結果で断る", async () => {
    repo.update.mockResolvedValue(CAPACITY_TOO_SMALL);
    repo.findById.mockResolvedValueOnce(row({ registeredCount: 2 })).mockResolvedValueOnce(row({ registeredCount: 4 }));
    expect(await failure(service.update(ORGANIZER, 10n, { capacity: 3 }))).toMatchObject({
      status: 409,
      fields: { capacity: ["定員は、今の参加者数（4人）より少なくできません"] },
    });
  });

  // EVS-17（Claude のレビューの指摘）
  it("確かめたあとに中止・開始されたら、条件付きの UPDATE の結果で断る", async () => {
    repo.update.mockResolvedValue(NOT_OPEN);
    expect(await failure(service.update(ORGANIZER, 10n, { title: "新しい題" }))).toMatchObject({
      status: 409,
      code: "EVENT_NOT_OPEN",
    });
  });
});

describe("公開・中止・削除", () => {
  // EVS-12
  it("下書きを公開する", async () => {
    repo.findById.mockResolvedValue(row({ status: "DRAFT", publishedAt: null }));
    await service.publish(ORGANIZER, 10n);
    expect(repo.publish).toHaveBeenCalledWith(10n, NOW);
  });

  it("開始が過ぎた下書きは公開できない", async () => {
    repo.findById.mockResolvedValue(row({ status: "DRAFT", publishedAt: null, startsAt: NOW, deadlineAt: NOW }));
    expect(await failure(service.publish(ORGANIZER, 10n))).toMatchObject({
      status: 400,
      fields: { startsAt: ["開始の日時を直してから公開してください"] },
    });
  });

  it("公開中は公開できない", async () => {
    expect(await failure(service.publish(ORGANIZER, 10n))).toMatchObject({ status: 409, code: "EVENT_NOT_OPEN" });
  });

  // EVS-13
  it("中止できないとき（リポジトリの条件に合わない）は 409", async () => {
    repo.cancel.mockResolvedValue(null);
    expect(await failure(service.cancel(ORGANIZER, 10n))).toMatchObject({ status: 409, code: "EVENT_NOT_OPEN" });
  });

  it("中止は今の時刻で行う", async () => {
    await service.cancel(ORGANIZER, 10n);
    expect(repo.cancel).toHaveBeenCalledWith(10n, NOW);
  });

  // EVS-20（段階6）
  it("中止の通知は、COMMIT のあとに送る。中止できなければ送らない", async () => {
    const created = [{ id: 8n, userId: OTHER, eventId: 10n, type: "EVENT_CANCELED" as const }];
    repo.cancel.mockResolvedValue(created);
    await service.cancel(ORGANIZER, 10n);
    expect(notifications.deliver).toHaveBeenCalledWith(created);
    notifications.deliver.mockClear();
    repo.cancel.mockResolvedValue(null);
    await service.cancel(ORGANIZER, 10n).catch(() => undefined);
    expect(notifications.deliver).not.toHaveBeenCalled();
  });

  // EVS-14
  it("申し込みがあれば消せない", async () => {
    repo.delete.mockResolvedValue(HAS_REGISTRATIONS);
    expect(await failure(service.remove(ORGANIZER, 10n))).toMatchObject({ status: 409, code: "HAS_REGISTRATIONS" });
  });
});

describe("一覧", () => {
  // EVS-15
  it("一覧では説明を200文字にする。詳細では全部", async () => {
    const long = row({ description: "あ".repeat(201) });
    repo.listPublished.mockResolvedValue({ rows: [long], next: null });
    repo.findById.mockResolvedValue(long);
    const list = await service.list(OTHER, {});
    expect([...list.items[0].description]).toHaveLength(200);
    expect([...(await service.get(OTHER, 10n)).description]).toHaveLength(201);
  });

  it("申し込んでいるかは、20件の ID でまとめて1回だけ調べる", async () => {
    repo.listPublished.mockResolvedValue({ rows: [row({ id: 1n }), row({ id: 2n })], next: null });
    await service.list(OTHER, {});
    expect(repo.registeredEventIds).toHaveBeenCalledTimes(1);
    expect(repo.registeredEventIds).toHaveBeenCalledWith(OTHER, [1n, 2n]);
  });

  // EVS-16
  it.each([
    ["abc"],
    [Buffer.from(JSON.stringify(["x", "1"])).toString("base64url")],
    [Buffer.from(JSON.stringify(["2027-01-01T00:00:00.000Z", "0"])).toString("base64url")],
    [["a", "b"]],
  ])("読めない続きの印 %j は 400", async (cursor) => {
    expect(await failure(service.list(OTHER, { cursor }))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
  });

  it("探す条件を確かめてから、リポジトリに渡す（段階3）", async () => {
    repo.listPublished.mockResolvedValue({ rows: [], next: null });
    await service.list(OTHER, { q: "React　入門", tag: "React", sort: "popular" });
    expect(repo.listPublished).toHaveBeenCalledWith(
      NOW,
      expect.objectContaining({ words: ["React", "入門"], tags: ["react"], order: "popular" }),
      null,
    );
  });

  // ES-07
  it("続きの印の並べ替えが、今の並べ替えと違えば 400。リポジトリを呼ばない", async () => {
    const cursor = encodeCursor({ order: "new", at: NOW, id: 1n });
    expect(await failure(service.list(OTHER, { cursor }))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
    expect(repo.listPublished).not.toHaveBeenCalled();
    repo.listPublished.mockResolvedValue({ rows: [], next: null });
    await service.list(OTHER, { cursor, sort: "new" });
    expect(repo.listPublished).toHaveBeenCalledWith(NOW, expect.objectContaining({ order: "new" }), {
      order: "new",
      at: NOW,
      id: 1n,
    });
  });

  it("その人がいなければ、主催の一覧は 404", async () => {
    users.findById.mockResolvedValue(null);
    expect(await failure(service.listByOrganizer(OTHER, 99n, undefined))).toMatchObject({ status: 404 });
  });
});

describe("自分の参加予定の時期（段階4）", () => {
  // RS-08
  it("tab がなければ「これから」、past なら「過去」で読む", async () => {
    await service.listRegistered(OTHER, undefined, undefined);
    await service.listRegistered(OTHER, "upcoming", undefined);
    await service.listRegistered(OTHER, "past", undefined);
    expect(repo.listRegistered.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      [OTHER, false],
      [OTHER, false],
      [OTHER, true],
    ]);
  });

  // RS-08
  it.each([["abc"], [["upcoming", "past"]]])("決めた時期でなければ 400（%j）", async (tab) => {
    expect(await failure(service.listRegistered(OTHER, tab, undefined))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
    expect(repo.listRegistered).not.toHaveBeenCalled();
  });

  // RS-08
  it("続きの印は、時期の並べ替えに合うものだけ", async () => {
    const pastCursor = encodeCursor({ order: "past", at: NOW, id: 1n });
    await service.listRegistered(OTHER, "past", pastCursor);
    expect(repo.listRegistered.mock.calls[0][3]).toEqual({ order: "past", at: NOW, id: 1n });
    expect(await failure(service.listRegistered(OTHER, "upcoming", pastCursor))).toMatchObject({ status: 400 });
  });
});

describe("主催するイベントのタブ（段階5）", () => {
  // OGS-01
  it("tab がなければ「公開中」で読み、タブごとの件数も返す", async () => {
    repo.listOrganized.mockResolvedValue({ rows: [row()], next: null });
    const result = await service.listOrganized(ORGANIZER, undefined, undefined);
    expect(repo.listOrganized).toHaveBeenCalledWith(ORGANIZER, "published", NOW, null);
    expect(repo.countOrganized).toHaveBeenCalledWith(ORGANIZER, NOW);
    expect(result.counts).toEqual(COUNTS);
    expect(result.items.map((e) => [e.id, e.isOrganizer])).toEqual([["10", true]]);
  });

  // OGS-01
  it.each(["draft", "published", "canceled", "ended"])("%s のタブで読む", async (tab) => {
    await service.listOrganized(ORGANIZER, tab, undefined);
    expect(repo.listOrganized.mock.calls[0][1]).toBe(tab);
  });

  // OGS-01
  it.each([["abc"], [["draft", "ended"]], ["toString"]])("決めたタブでなければ 400（%j）", async (tab) => {
    expect(await failure(service.listOrganized(ORGANIZER, tab, undefined))).toMatchObject({
      status: 400,
      code: "BAD_REQUEST",
    });
    expect(repo.listOrganized).not.toHaveBeenCalled();
  });

  // OGS-01
  it("続きの印は、タブの並べ替えに合うものだけ（下書き＝作った新しい順、中止と終了＝開始の新しい順）", async () => {
    const newCursor = encodeCursor({ order: "new", at: NOW, id: 1n });
    const pastCursor = encodeCursor({ order: "past", at: NOW, id: 1n });
    await service.listOrganized(ORGANIZER, "draft", newCursor);
    await service.listOrganized(ORGANIZER, "ended", pastCursor);
    await service.listOrganized(ORGANIZER, "canceled", pastCursor);
    expect(repo.listOrganized.mock.calls.map((c) => c[3])).toEqual([
      { order: "new", at: NOW, id: 1n },
      { order: "past", at: NOW, id: 1n },
      { order: "past", at: NOW, id: 1n },
    ]);
    expect(await failure(service.listOrganized(ORGANIZER, "published", pastCursor))).toMatchObject({ status: 400 });
  });
});

describe("やり取りの項目（機能定義書 08 7章）", () => {
  // CMS-04
  it("質問の数と、主催者がお知らせを送れるかを付ける", async () => {
    repo.findById.mockResolvedValue(row({ _count: { questions: 3 } }));
    expect(await service.get(ORGANIZER, 10n)).toMatchObject({ questionCount: 3, canAnnounce: true, feedback: null });
    expect(await service.get(OTHER, 10n)).toMatchObject({ questionCount: 3, canAnnounce: false, feedback: null });
  });

  // CMS-05 アンケートを送ったかは、申し込み中で終わったものだけ、まとめて1回だけ調べる
  it("一覧では、申し込み中で終わったイベントのアンケートを、1回だけ調べる", async () => {
    const ended = { startsAt: hours(-3), endsAt: hours(-1), deadlineAt: hours(-3) };
    repo.listRegistered.mockResolvedValue({
      rows: [row({ id: 10n, ...ended }), row({ id: 11n, ...ended }), row({ id: 12n })],
      next: null,
    });
    repo.registeredEventIds.mockResolvedValue(new Set([10n, 11n, 12n]));
    repo.feedbackSentEventIds.mockResolvedValue(new Set([11n]));
    const { items } = await service.listRegistered(OTHER, "past", undefined);
    expect(items.map((e) => e.feedback)).toEqual(["CAN_SEND", "SENT", null]);
    expect(repo.feedbackSentEventIds.mock.calls).toEqual([[OTHER, [10n, 11n]]]);
  });
});
