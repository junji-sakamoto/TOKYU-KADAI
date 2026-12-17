import { describe, expect, it } from "vitest";
import {
  formatDateTime,
  formatRange,
  formatShort,
  formatTime,
  isoToJstLocal,
  jstDateKey,
  jstDateRangeToUtc,
  jstDateStartIso,
  jstLocalToIso,
} from "./datetime";

// パソコンの時間帯が日本でなくても同じ結果になること(npm run test:tz で、ロサンゼルスでも動かす)
describe("日本時間と UTC の変換", () => {
  it("入力欄の日本時間を UTC にする(9時間引く)", () => {
    expect(jstLocalToIso("2027-01-10T10:00")).toBe("2027-01-10T01:00:00.000Z");
  });

  it("日本時間の 0:00〜8:59 は、UTC では前の日になる", () => {
    expect(jstLocalToIso("2027-01-10T00:00")).toBe("2027-01-09T15:00:00.000Z");
    expect(jstLocalToIso("2027-01-10T08:59")).toBe("2027-01-09T23:59:00.000Z");
    expect(jstLocalToIso("2027-01-10T09:00")).toBe("2027-01-10T00:00:00.000Z");
  });

  it("年をまたぐ", () => {
    expect(jstLocalToIso("2027-01-01T00:30")).toBe("2026-12-31T15:30:00.000Z");
  });

  it("ない日付や、形のおかしい値は null", () => {
    expect(jstLocalToIso("2027-02-30T10:00")).toBeNull();
    expect(jstLocalToIso("2027-13-01T10:00")).toBeNull();
    expect(jstLocalToIso("2027/01/10 10:00")).toBeNull();
    expect(jstLocalToIso("")).toBeNull();
  });

  it("うるう年の2月29日は受け付ける", () => {
    expect(jstLocalToIso("2028-02-29T12:00")).toBe("2028-02-29T03:00:00.000Z");
    expect(jstLocalToIso("2027-02-29T12:00")).toBeNull();
  });

  it("UTC を入力欄の日本時間に戻す", () => {
    expect(isoToJstLocal("2027-01-09T15:00:00.000Z")).toBe("2027-01-10T00:00");
    expect(isoToJstLocal(jstLocalToIso("2027-03-05T23:45")!)).toBe("2027-03-05T23:45");
  });

  it("日本時間の日付", () => {
    expect(jstDateKey("2027-01-09T14:59:00.000Z")).toBe("2027-01-09");
    expect(jstDateKey("2027-01-09T15:00:00.000Z")).toBe("2027-01-10");
  });
});

describe("日付の範囲(日本時間)を UTC の [始まり, 終わり) にする", () => {
  it("終わりの日の 23:59 まで入る", () => {
    expect(jstDateRangeToUtc("2027-01-10", "2027-01-12")).toEqual({
      gte: "2027-01-09T15:00:00.000Z",
      lt: "2027-01-12T15:00:00.000Z",
    });
  });

  it("同じ日なら、その1日", () => {
    expect(jstDateRangeToUtc("2027-01-10", "2027-01-10")).toEqual({
      gte: "2027-01-09T15:00:00.000Z",
      lt: "2027-01-10T15:00:00.000Z",
    });
  });

  it("片方だけでもよい", () => {
    expect(jstDateRangeToUtc("2027-01-10")).toEqual({ gte: "2027-01-09T15:00:00.000Z" });
    expect(jstDateRangeToUtc(undefined, "2027-12-31")).toEqual({ lt: "2027-12-31T15:00:00.000Z" });
  });

  it("日付だけの始まり", () => {
    expect(jstDateStartIso("2027-01-10")).toBe("2027-01-09T15:00:00.000Z");
    expect(jstDateStartIso("2027-01-32")).toBeNull();
  });
});

describe("表示", () => {
  const now = new Date("2027-06-01T00:00:00.000Z");

  it("時刻と日時", () => {
    expect(formatTime("2027-01-09T15:30:00.000Z")).toBe("0:30");
    expect(formatDateTime("2027-01-10T01:00:00.000Z")).toBe("2027年1月10日(日) 10:00");
    expect(formatShort("2027-01-01T20:05:00.000Z")).toBe("2027/01/02 05:05");
  });

  it("同じ日のうちに終わる", () => {
    expect(formatRange("2027-01-10T01:00:00.000Z", "2027-01-10T03:00:00.000Z", now)).toBe("1月10日(日) 10:00〜12:00");
  });

  it("日本時間の 0時をまたぐと、終わりの日付も出す", () => {
    // 1月10日 23:30〜1月11日 0:30(UTC ではどちらも 1月10日)
    expect(formatRange("2027-01-10T14:30:00.000Z", "2027-01-10T15:30:00.000Z", now)).toBe("1月10日(日) 23:30〜1月11日(月) 0:30");
  });

  it("今年でなければ年も出す", () => {
    expect(formatRange("2028-01-10T01:00:00.000Z", "2028-01-10T03:00:00.000Z", now)).toBe("2028年1月10日(月) 10:00〜12:00");
  });

  it("「今年」も日本時間で決める(UTC ではまだ 12月31日)", () => {
    const newYearJst = new Date("2026-12-31T16:00:00.000Z"); // 日本時間 2027年1月1日 1:00
    expect(formatRange("2027-01-10T01:00:00.000Z", "2027-01-10T03:00:00.000Z", newYearJst)).toBe("1月10日(日) 10:00〜12:00");
  });

  it("年をまたいで終わる", () => {
    expect(formatRange("2027-12-31T14:00:00.000Z", "2027-12-31T16:00:00.000Z", now)).toBe("12月31日(金) 23:00〜2028年1月1日(土) 1:00");
  });
});
