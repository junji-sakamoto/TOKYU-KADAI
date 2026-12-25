// 申し込みとキャンセル（docs/テスト設計/02_サービス.md 段階4 RS、docs/機能定義書/04_申し込み.md 4章）。
// リポジトリをまねにして、断る理由の決め方だけを確かめる。「今」は vi.setSystemTime で決める。
// 定員を超えないこと（同時の申し込み）は、本物のデータベースで確かめる（test/registrations.repository.int-spec.ts）
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import type { EventRow, EventsRepository } from "../events/events.repository.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ALREADY_REGISTERED, REJECTED, type RegistrationsRepository } from "./registrations.repository.js";
import { RegistrationsService } from "./registrations.service.js";

const NOW = new Date("2027-01-01T00:00:00.000Z");
const ORGANIZER = 1n;
const USER = 2n;
const EVENT = 10n;
const minutes = (m: number) => new Date(NOW.getTime() + m * 60_000);

function row(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: EVENT,
    organizerId: ORGANIZER,
    categoryId: 1,
    title: "React 入門",
    description: "説明",
    status: "PUBLISHED",
    format: "VENUE",
    venue: "会場",
    onlineUrl: null,
    startsAt: minutes(24 * 60),
    endsAt: minutes(26 * 60),
    deadlineAt: minutes(24 * 60),
    capacity: 10,
    registeredCount: 10,
    publishedAt: NOW,
    canceledAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    organizer: { id: ORGANIZER, displayName: "主催者" },
    category: { id: 1, slug: "programming", name: "プログラミング", sortOrder: 1 },
    tags: [],
    _count: { questions: 0 },
    ...overrides,
  };
}

let registrations: { register: Mock<RegistrationsRepository["register"]>; cancel: Mock<RegistrationsRepository["cancel"]> };
let events: { findById: Mock<EventsRepository["findById"]>; registeredEventIds: Mock<EventsRepository["registeredEventIds"]> };
let notifications: { deliver: Mock<NotificationsService["deliver"]> };
let service: RegistrationsService;
const CREATED = [{ id: 1n, userId: USER, eventId: EVENT, type: "REGISTRATION_CONFIRMED" as const }];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  registrations = {
    register: vi.fn<RegistrationsRepository["register"]>().mockResolvedValue(REJECTED),
    cancel: vi.fn<RegistrationsRepository["cancel"]>().mockResolvedValue({ kind: "canceled", registeredCount: 18, capacity: 30, notifications: CREATED }),
  };
  events = {
    findById: vi.fn<EventsRepository["findById"]>().mockResolvedValue(row()),
    registeredEventIds: vi.fn<EventsRepository["registeredEventIds"]>().mockResolvedValue(new Set()),
  };
  notifications = { deliver: vi.fn<NotificationsService["deliver"]>().mockResolvedValue(0) };
  service = new RegistrationsService(
    registrations as unknown as RegistrationsRepository,
    events as unknown as EventsRepository,
    notifications as unknown as NotificationsService,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

async function failure(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  const { status, code, message } = error as ApiError;
  return { status, code, message };
}

describe("申し込む", () => {
  // RS-01、RS-05（キャンセル済みの行を戻したときも、リポジトリは同じ「成功」を返す）
  it("席があれば申し込め、申し込みと新しい参加者数、残りの席を返す", async () => {
    registrations.register.mockResolvedValue({
      kind: "registered",
      registration: { id: 5n, registeredAt: NOW },
      registeredCount: 19,
      capacity: 30,
      notifications: CREATED,
    });
    await expect(service.register(USER, EVENT)).resolves.toEqual({
      registration: { id: "5", eventId: "10", status: "REGISTERED", registeredAt: NOW.toISOString() },
      registeredCount: 19,
      remainingSeats: 11,
    });
    // 判定はサーバーの「今」で行う
    expect(registrations.register).toHaveBeenCalledWith(EVENT, USER, NOW);
    // 成功したときは、読み直さない
    expect(events.findById).not.toHaveBeenCalled();
    // RS-09 同じトランザクションで作った通知を、COMMIT のあとに送る
    expect(notifications.deliver).toHaveBeenCalledWith(CREATED);
  });

  // RS-02
  it("満席なら EVENT_FULL", async () => {
    expect(await failure(service.register(USER, EVENT))).toEqual({
      status: 409,
      code: "EVENT_FULL",
      message: "満席になったため申し込めませんでした",
    });
  });

  // RS-03
  it("締め切りちょうどは DEADLINE_PASSED、1分前で席がなければ EVENT_FULL", async () => {
    events.findById.mockResolvedValue(row({ deadlineAt: NOW }));
    expect(await failure(service.register(USER, EVENT))).toMatchObject({ code: "DEADLINE_PASSED", message: "申込の締め切りを過ぎました" });
    events.findById.mockResolvedValue(row({ deadlineAt: minutes(1) }));
    expect(await failure(service.register(USER, EVENT))).toMatchObject({ code: "EVENT_FULL" });
  });

  // RS-04
  it("主催者は、満席・締め切り後でも OWN_EVENT", async () => {
    events.findById.mockResolvedValue(row({ deadlineAt: minutes(-1) }));
    expect(await failure(service.register(ORGANIZER, EVENT))).toEqual({
      status: 409,
      code: "OWN_EVENT",
      message: "自分が主催するイベントには申し込めません",
    });
  });

  // RS-06
  it.each<[string, EventRow | null, boolean, number, string]>([
    ["ないイベント", null, false, 404, "NOT_FOUND"],
    ["ほかの人の下書き", row({ status: "DRAFT" }), false, 404, "NOT_FOUND"],
    ["中止", row({ status: "CANCELED", canceledAt: NOW }), true, 409, "EVENT_NOT_OPEN"],
    ["締め切り後で申し込み済み", row({ deadlineAt: minutes(-1) }), true, 409, "DEADLINE_PASSED"],
    ["申し込み済みで満席", row(), true, 409, "ALREADY_REGISTERED"],
  ])("断る理由は決めた順で1つ選ぶ：%s", async (_, event, registered, status, code) => {
    events.findById.mockResolvedValue(event);
    events.registeredEventIds.mockResolvedValue(new Set(registered ? [EVENT] : []));
    expect(await failure(service.register(USER, EVENT))).toMatchObject({ status, code });
  });

  // RS-06
  it("自分の下書きは、主催者なので OWN_EVENT", async () => {
    events.findById.mockResolvedValue(row({ status: "DRAFT" }));
    expect(await failure(service.register(ORGANIZER, EVENT))).toMatchObject({ code: "OWN_EVENT" });
  });

  // RS-06
  it("リポジトリが「すでに申し込み中」を返したら ALREADY_REGISTERED（読み直さない）", async () => {
    registrations.register.mockResolvedValue(ALREADY_REGISTERED);
    expect(await failure(service.register(USER, EVENT))).toEqual({
      status: 409,
      code: "ALREADY_REGISTERED",
      message: "すでに申し込んでいます",
    });
    expect(events.findById).not.toHaveBeenCalled();
  });
});

describe("キャンセルする", () => {
  it("キャンセルでき、新しい参加者数と残りの席を返す", async () => {
    await expect(service.cancel(USER, EVENT)).resolves.toEqual({ registeredCount: 18, remainingSeats: 12 });
    expect(registrations.cancel).toHaveBeenCalledWith(EVENT, USER, NOW);
    // RS-09 主催者への通知を、COMMIT のあとに送る
    expect(notifications.deliver).toHaveBeenCalledWith(CREATED);
  });

  // RS-07
  it.each<[string, EventRow | null]>([
    ["ないイベント", null],
    ["ほかの人の下書き", row({ status: "DRAFT" })],
  ])("キャンセルを断る理由：%s は 404。リポジトリの書く関数を呼ばない", async (_, event) => {
    events.findById.mockResolvedValue(event);
    expect(await failure(service.cancel(USER, EVENT))).toEqual({ status: 404, code: "NOT_FOUND", message: "見つかりません" });
    expect(registrations.cancel).not.toHaveBeenCalled();
  });

  // RS-07
  it.each<["notFound" | "eventCanceled" | "started" | "notRegistered", number, string, string]>([
    ["notFound", 404, "NOT_FOUND", "見つかりません"],
    ["eventCanceled", 409, "EVENT_NOT_OPEN", "このイベントは申し込みを受け付けていません"],
    ["started", 409, "DEADLINE_PASSED", "開始したイベントはキャンセルできません"],
    ["notRegistered", 409, "NOT_REGISTERED", "このイベントには申し込んでいません"],
  ])("キャンセルを断る理由：リポジトリが %s を返す", async (reason, status, code, message) => {
    registrations.cancel.mockResolvedValue({ kind: "refused", reason });
    expect(await failure(service.cancel(USER, EVENT))).toEqual({ status, code, message });
  });
});
