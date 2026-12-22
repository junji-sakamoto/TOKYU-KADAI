// 日ごとの申込数の並べ方（docs/テスト設計/02_サービス.md 段階5 OGS-06）
import { describe, expect, it } from "vitest";
import { fillDaily } from "./daily.js";

/** 日本時間の日時（+09:00）で書く */
const jst = (local: string) => new Date(`${local}+09:00`);

describe("fillDaily", () => {
  // OGS-06
  it("始まりの日から終わりの日まで、0件の日も入れて並べる", () => {
    const counts = new Map([
      ["2027-01-01", 2],
      ["2027-01-03", 1],
    ]);
    expect(fillDaily(jst("2027-01-01T10:00:00"), jst("2027-01-03T09:00:00"), counts)).toEqual([
      { date: "2027-01-01", count: 2 },
      { date: "2027-01-02", count: 0 },
      { date: "2027-01-03", count: 1 },
    ]);
  });

  // OGS-06
  it("日付は日本時間で決める（UTC の 15:00 は次の日）", () => {
    const days = fillDaily(new Date("2027-01-01T14:59:59.999Z"), new Date("2027-01-01T15:00:00.000Z"), new Map());
    expect(days.map((d) => d.date)).toEqual(["2027-01-01", "2027-01-02"]);
  });

  // OGS-06
  it("月と年をまたいでも1日ずつ", () => {
    const days = fillDaily(jst("2026-12-30T12:00:00"), jst("2027-01-02T00:00:00"), new Map());
    expect(days.map((d) => d.date)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  // OGS-06
  it("始まりと終わりが同じ日なら1日だけ。終わりが前でも始まりの1日だけ", () => {
    expect(fillDaily(jst("2027-01-05T08:00:00"), jst("2027-01-05T09:00:00"), new Map([["2027-01-05", 3]]))).toEqual([
      { date: "2027-01-05", count: 3 },
    ]);
    expect(fillDaily(jst("2027-01-05T08:00:00"), jst("2027-01-04T09:00:00"), new Map())).toEqual([
      { date: "2027-01-05", count: 0 },
    ]);
  });
});
