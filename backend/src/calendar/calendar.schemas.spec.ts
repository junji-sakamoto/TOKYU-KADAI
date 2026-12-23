// カレンダーの期間の指定（docs/テスト設計/02_サービス.md 段階7 CLS-01〜CLS-03）
import { describe, expect, it } from "vitest";
import { ApiError } from "../common/api-error.js";
import { parseCalendarQuery } from "./calendar.schemas.js";

const FROM = "2026-12-27T15:00:00.000Z"; // 日本時間 12/28 0:00
const to = (days: number, ms = 0) => new Date(Date.parse(FROM) + days * 86_400_000 + ms).toISOString();

function badRequest(raw: unknown) {
  try {
    parseCalendarQuery(raw);
  } catch (error) {
    return error instanceof ApiError ? { status: error.status, code: error.code } : error;
  }
  return "通ってしまった";
}

describe("期間の指定", () => {
  // CLS-01
  it("42日ちょうどまで通り、scope がなければ all", () => {
    expect(parseCalendarQuery({ from: FROM, to: to(42) })).toEqual({
      from: new Date(FROM),
      to: new Date(to(42)),
      scope: "all",
    });
    // 時差を +09:00 で書いても同じ時刻
    expect(parseCalendarQuery({ from: "2026-12-28T00:00:00+09:00", to: to(7), scope: "mine" })).toEqual({
      from: new Date(FROM),
      to: new Date(to(7)),
      scope: "mine",
    });
  });

  // CLS-02
  it.each([
    ["42日と1ミリ秒", { from: FROM, to: to(42, 1) }],
    ["始まりと終わりが同じ", { from: FROM, to: FROM }],
    ["終わりが始まりより前", { from: to(1), to: FROM }],
  ])("長さがおかしければ 400（%s）", (_name, raw) => {
    expect(badRequest(raw)).toEqual({ status: 400, code: "BAD_REQUEST" });
  });

  // CLS-03
  it.each([
    ["from がない", { to: to(7) }],
    ["日付だけ", { from: "2026-12-28", to: "2027-01-04" }],
    ["時差がない", { from: "2026-12-28T00:00:00", to: "2027-01-04T00:00:00" }],
    ["日時でない", { from: "abc", to: to(7) }],
    ["ない日付", { from: "2027-02-30T00:00:00Z", to: "2027-03-05T00:00:00Z" }],
    ["同じ名前が2つ", { from: [FROM, FROM], to: to(7) }],
    ["決めた scope でない", { from: FROM, to: to(7), scope: "others" }],
  ])("形が違えば 400（%s）", (_name, raw) => {
    expect(badRequest(raw)).toEqual({ status: 400, code: "BAD_REQUEST" });
  });
});
