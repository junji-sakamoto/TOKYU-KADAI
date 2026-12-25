// 主催者の画面（docs/テスト設計/02_サービス.md 段階5 OGS-02、OGS-06、OGS-07）。
// 権限の決め方を本物で確かめるため、EventsService は本物を使い、リポジトリだけをまねにする。「今」は vi.setSystemTime で決める
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import type { EventRow, EventsRepository } from "../events/events.repository.js";
import { EventsService } from "../events/events.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { UsersRepository } from "../users/users.repository.js";
import { BOM } from "./csv.js";
import type { OrganizerRepository, ParticipantRow } from "./organizer.repository.js";
import { OrganizerService } from "./organizer.service.js";

/** 日本時間で 2027-01-03 12:00 */
const NOW = new Date("2027-01-03T03:00:00.000Z");
const ORGANIZER = 1n;
const OTHER = 2n;

function event(overrides: Partial<EventRow> = {}): EventRow {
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
    // 日本時間で 1/5 10:00 開始
    startsAt: new Date("2027-01-05T01:00:00.000Z"),
    endsAt: new Date("2027-01-05T03:00:00.000Z"),
    deadlineAt: new Date("2027-01-05T01:00:00.000Z"),
    capacity: 30,
    registeredCount: 18,
    // 日本時間で 1/1 9:00 公開
    publishedAt: new Date("2027-01-01T00:00:00.000Z"),
    canceledAt: null,
    createdAt: new Date("2026-12-30T00:00:00.000Z"),
    updatedAt: NOW,
    organizer: { id: ORGANIZER, displayName: "主催者" },
    category: { id: 1, slug: "programming", name: "プログラミング", sortOrder: 1 },
    tags: [],
    _count: { questions: 0 },
    ...overrides,
  };
}

const participant = (name: string, canceledAt: Date | null): ParticipantRow => ({
  status: canceledAt ? "CANCELED" : "REGISTERED",
  registeredAt: new Date("2027-01-02T04:05:00.000Z"),
  canceledAt,
  user: { id: 5n, displayName: name },
});

let findById: Mock<EventsRepository["findById"]>;
let organizerRepo: { [K in keyof OrganizerRepository]: Mock<OrganizerRepository[K]> };
let service: OrganizerService;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  findById = vi.fn<EventsRepository["findById"]>().mockResolvedValue(event());
  organizerRepo = {
    participants: vi.fn<OrganizerRepository["participants"]>().mockResolvedValue({
      registered: [participant("鈴木一郎", null)],
      canceled: [participant("佐藤花子", new Date("2027-01-02T05:00:00.000Z"))],
    }),
    canceledCount: vi.fn<OrganizerRepository["canceledCount"]>().mockResolvedValue(3),
    dailyCounts: vi.fn<OrganizerRepository["dailyCounts"]>().mockResolvedValue(new Map([["2027-01-02", 4]])),
  };
  const events = new EventsService({ findById } as unknown as EventsRepository, {} as UsersRepository, {} as NotificationsService);
  service = new OrganizerService(events, organizerRepo as unknown as OrganizerRepository);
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

const calls = {
  participants: (viewer: bigint) => service.participants(viewer, 10n),
  csv: (viewer: bigint) => service.csv(viewer, 10n),
  stats: (viewer: bigint) => service.stats(viewer, 10n),
};

describe("主催者でなければ断る", () => {
  // OGS-02
  it.each(Object.keys(calls) as (keyof typeof calls)[])("%s：ほかの人の公開中・中止は 403", async (name) => {
    for (const status of ["PUBLISHED", "CANCELED"] as const) {
      findById.mockResolvedValue(event({ status }));
      expect(await failure(calls[name](OTHER))).toEqual({
        status: 403,
        code: "FORBIDDEN",
        message: "この操作は主催者だけができます",
      });
    }
    expect(organizerRepo.participants).not.toHaveBeenCalled();
    expect(organizerRepo.dailyCounts).not.toHaveBeenCalled();
  });

  // OGS-02
  it.each(Object.keys(calls) as (keyof typeof calls)[])("%s：ほかの人の下書きと、ないイベントは 404", async (name) => {
    findById.mockResolvedValue(event({ status: "DRAFT" }));
    expect(await failure(calls[name](OTHER))).toMatchObject({ status: 404, code: "NOT_FOUND" });
    findById.mockResolvedValue(null);
    expect(await failure(calls[name](ORGANIZER))).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  // OGS-02
  it("主催者なら、自分の下書きも見られる", async () => {
    findById.mockResolvedValue(event({ status: "DRAFT", publishedAt: null }));
    await expect(service.stats(ORGANIZER, 10n)).resolves.toMatchObject({ registeredCount: 18 });
  });
});

describe("参加者の一覧と CSV", () => {
  it("参加者は、ID を文字にし、日時を ISO の形で返す。メールアドレスは含まない", async () => {
    const result = await service.participants(ORGANIZER, 10n);
    expect(result).toEqual({
      registered: [{ user: { id: "5", displayName: "鈴木一郎" }, registeredAt: "2027-01-02T04:05:00.000Z", canceledAt: null }],
      canceled: [
        {
          user: { id: "5", displayName: "佐藤花子" },
          registeredAt: "2027-01-02T04:05:00.000Z",
          canceledAt: "2027-01-02T05:00:00.000Z",
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain("@");
  });

  it("CSV は、申し込み中、キャンセルの順", async () => {
    const csv = await service.csv(ORGANIZER, 10n);
    expect(csv.split("\r\n")).toEqual([
      `${BOM}表示名,状態,申し込んだ日時,キャンセルした日時`,
      "鈴木一郎,申し込み中,2027/01/02 13:05,",
      "佐藤花子,キャンセル,2027/01/02 13:05,2027/01/02 14:00",
      "",
    ]);
  });
});

describe("数字とグラフ", () => {
  // OGS-06
  it("公開した日から今日まで（開始が先）。数のない日は 0", async () => {
    const stats = await service.stats(ORGANIZER, 10n);
    expect(stats).toEqual({
      registeredCount: 18,
      canceledCount: 3,
      capacity: 30,
      fillRate: 60,
      daily: [
        { date: "2027-01-01", count: 0 },
        { date: "2027-01-02", count: 4 },
        { date: "2027-01-03", count: 0 },
      ],
    });
  });

  // OGS-06
  it("開始の日が過ぎていたら、開始の日まで", async () => {
    vi.setSystemTime(new Date("2027-01-09T00:00:00.000Z"));
    const { daily } = await service.stats(ORGANIZER, 10n);
    expect(daily.map((d) => d.date)).toEqual(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"]);
  });

  // OGS-06
  it("下書き（公開した日がない）は、作った日から", async () => {
    findById.mockResolvedValue(event({ status: "DRAFT", publishedAt: null }));
    const { daily } = await service.stats(ORGANIZER, 10n);
    // 作った日は UTC 12/30 0:00 ＝ 日本時間 12/30 9:00
    expect(daily[0].date).toBe("2026-12-30");
    expect(daily.at(-1)?.date).toBe("2027-01-03");
  });

  // OGS-07
  it.each([
    [30, 18, 60],
    [3, 1, 33],
    [3, 2, 67],
    [10, 0, 0],
    [10, 10, 100],
  ])("定員 %i に %i 人なら %i%", async (capacity, registeredCount, fillRate) => {
    findById.mockResolvedValue(event({ capacity, registeredCount }));
    expect((await service.stats(ORGANIZER, 10n)).fillRate).toBe(fillRate);
  });
});
