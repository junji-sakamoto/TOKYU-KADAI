// カレンダー（docs/テスト設計/02_サービス.md 段階7 CLS-04〜CLS-06）。リポジトリだけをまねにする
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import type { CalendarRepository, CalendarRow } from "./calendar.repository.js";
import { CalendarService } from "./calendar.service.js";

const ME = 1n;
const OTHER = 2n;

function row(overrides: Partial<CalendarRow> = {}): CalendarRow {
  return {
    id: 12n,
    title: "React 入門ハンズオン",
    startsAt: new Date("2027-01-10T01:00:00.000Z"),
    endsAt: new Date("2027-01-10T03:00:00.000Z"),
    status: "PUBLISHED",
    organizerId: OTHER,
    registrations: [],
    ...overrides,
  };
}

function setup(rows: CalendarRow[], truncated = false) {
  const list = vi.fn<CalendarRepository["list"]>().mockResolvedValue({ rows, truncated });
  const service = new CalendarService({ list } as unknown as CalendarRepository);
  return { service, list };
}

const QUERY = { from: "2026-12-27T15:00:00.000Z", to: "2027-02-07T15:00:00.000Z" };

describe("カレンダー", () => {
  // CLS-04
  it("画面の形にし、自分との関係を付ける", async () => {
    const { service, list } = setup([
      row({ id: 1n, organizerId: ME, status: "DRAFT" }),
      row({ id: 2n, registrations: [{ id: 9n }], status: "CANCELED" }),
      row({ id: 3n }),
    ]);
    const result = await service.list(ME, { ...QUERY, scope: "mine" });
    expect(list).toHaveBeenCalledWith(ME, new Date(QUERY.from), new Date(QUERY.to), "mine");
    expect(result).toEqual({
      items: [
        { id: "1", title: "React 入門ハンズオン", startsAt: "2027-01-10T01:00:00.000Z", endsAt: "2027-01-10T03:00:00.000Z", status: "DRAFT", role: "ORGANIZER" },
        { id: "2", title: "React 入門ハンズオン", startsAt: "2027-01-10T01:00:00.000Z", endsAt: "2027-01-10T03:00:00.000Z", status: "CANCELED", role: "REGISTERED" },
        { id: "3", title: "React 入門ハンズオン", startsAt: "2027-01-10T01:00:00.000Z", endsAt: "2027-01-10T03:00:00.000Z", status: "PUBLISHED", role: "NONE" },
      ],
      truncated: false,
    });
  });

  // CLS-05
  it("多すぎたことを、そのまま知らせる", async () => {
    const { service } = setup([row()], true);
    expect((await service.list(ME, QUERY)).truncated).toBe(true);
  });

  // CLS-06
  it("期間の指定がおかしければ、リポジトリを呼ばずに 400", async () => {
    const { service, list } = setup([]);
    await expect(service.list(ME, { from: QUERY.from })).rejects.toBeInstanceOf(ApiError);
    expect(list).not.toHaveBeenCalled();
  });
});
