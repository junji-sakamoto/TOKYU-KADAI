// 受付の状態（docs/テスト設計/02_サービス.md 段階2 AV、docs/機能一覧.md 3.4）
import { describe, expect, it } from "vitest";
import { computeAvailability } from "./availability.js";

const NOW = new Date("2027-01-10T00:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

/** 受付中のイベント（開始は1日後、締め切りは開始と同じ、定員10で参加者0） */
function event(overrides: Partial<Parameters<typeof computeAvailability>[0]> = {}) {
  return {
    status: "PUBLISHED" as const,
    startsAt: at(24 * 60),
    endsAt: at(26 * 60),
    deadlineAt: at(24 * 60),
    capacity: 10,
    registeredCount: 0,
    ...overrides,
  };
}

describe("computeAvailability", () => {
  // AV-01
  it.each([
    ["中止で終了後", { status: "CANCELED" as const, startsAt: at(-120), endsAt: at(-60), deadlineAt: at(-120) }, "CANCELED"],
    ["終了後で満席", { startsAt: at(-120), endsAt: at(-60), deadlineAt: at(-120), registeredCount: 10 }, "ENDED"],
    ["開始後で締め切り後", { startsAt: at(-10), endsAt: at(60), deadlineAt: at(-60) }, "ONGOING"],
    ["締め切り後で満席", { deadlineAt: at(-1), registeredCount: 10 }, "CLOSED"],
  ])("判定の順番：%s は %s", (_label, overrides, expected) => {
    expect(computeAvailability(event(overrides), NOW)).toBe(expected);
  });

  // AV-02
  it("時刻がちょうどのときは「過ぎた」側。1ミリ秒前は受付中", () => {
    expect(computeAvailability(event({ deadlineAt: NOW }), NOW)).toBe("CLOSED");
    expect(computeAvailability(event({ deadlineAt: new Date(NOW.getTime() + 1) }), NOW)).toBe("OPEN");
    expect(computeAvailability(event({ startsAt: NOW, deadlineAt: NOW }), NOW)).toBe("ONGOING");
    expect(computeAvailability(event({ startsAt: at(-60), deadlineAt: at(-60), endsAt: NOW }), NOW)).toBe("ENDED");
  });

  // AV-03
  it.each([
    [10, 8, "FEW_LEFT"],
    [10, 7, "OPEN"],
    [3, 2, "FEW_LEFT"],
    [1, 0, "FEW_LEFT"],
    [10, 10, "FULL"],
  ])("定員 %i で参加者 %i なら %s", (capacity, registeredCount, expected) => {
    expect(computeAvailability(event({ capacity, registeredCount }), NOW)).toBe(expected);
  });
});
