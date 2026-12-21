// 続きの印（docs/テスト設計/02_サービス.md 段階3 ES-06、ES-07、段階2 EVS-16）
import { describe, expect, it } from "vitest";
import { type Cursor, decodeCursor, encodeCursor } from "./cursor.js";
import type { EventOrder } from "./search.js";

const at = new Date("2027-01-10T01:00:00.000Z");
const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("続きの印", () => {
  // ES-06
  it.each<Cursor>([
    { order: "start", at, id: 1n },
    { order: "new", at, id: 22n },
    { order: "past", at, id: 333n },
    { order: "popular", count: 0, id: 4n },
    { order: "popular", count: 12, id: 9_007_199_254_740_993n },
  ])("作って読み直すと元に戻る（%o）", (cursor) => {
    expect(decodeCursor(encodeCursor(cursor), cursor.order)).toEqual(cursor);
  });

  // ES-07
  it("並べ替えの種類が今の並べ替えと違えば 400（並べ替えを変えたら、最初から読む）", () => {
    const value = encodeCursor({ order: "new", at, id: 1n });
    expect(() => decodeCursor(value, "start")).toThrow(expect.objectContaining({ status: 400, code: "BAD_REQUEST" }));
  });

  it.each<[string, string, EventOrder]>([
    ["読めない文字", "abc", "start"],
    ["段階2の形（種類がない）", raw(["2027-01-10T01:00:00.000Z", "1"]), "start"],
    ["知らない種類", raw(["old", "2027-01-10T01:00:00.000Z", "1"]), "start"],
    ["申込の多い順で数でない", raw(["popular", "3", "1"]), "popular"],
    ["申込の多い順でマイナス", raw(["popular", -1, "1"]), "popular"],
    ["日時の形が違う", raw(["start", "2027-01-10", "1"]), "start"],
    ["ID が 0", raw(["start", "2027-01-10T01:00:00.000Z", "0"]), "start"],
  ])("%s は 400", (_label, value, order) => {
    expect(() => decodeCursor(value, order)).toThrow(expect.objectContaining({ status: 400, code: "BAD_REQUEST" }));
  });
});
