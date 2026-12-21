// 探す条件の確かめ（docs/テスト設計/02_サービス.md 段階3 ES-01〜ES-05、docs/機能定義書/03_探す.md 4章、7章）
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "../common/api-error.js";
import { jstDayStart, parseSearch, splitWords } from "./search.js";

/** 投げたエラーを取り出す */
function errorOf(fn: () => unknown): ApiError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("エラーになりませんでした");
}

describe("キーワード", () => {
  // ES-01
  it("前後の空白を除き、全角の空白でも区切る", () => {
    expect(splitWords("  React　入門  ")).toEqual(["React", "入門"]);
    expect(parseSearch({ q: "React　入門" }).words).toEqual(["React", "入門"]);
  });

  it("言葉は5つまで。6つ目からは使わない", () => {
    expect(splitWords("a b c d e f")).toEqual(["a", "b", "c", "d", "e"]);
  });

  it.each([[undefined], [""], ["　 　"]])("空 %j なら、キーワードの条件を付けない", (q) => {
    expect(parseSearch({ q }).words).toEqual([]);
  });

  it("100文字までは通り、101文字は 400", () => {
    expect(parseSearch({ q: "あ".repeat(100) }).words).toEqual(["あ".repeat(100)]);
    expect(errorOf(() => parseSearch({ q: "あ".repeat(101) }))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
  });
});

describe("タグ", () => {
  // ES-02
  it("1つなら文字、2つ以上なら配列で届く。どちらも正規化する", () => {
    expect(parseSearch({ tag: "React" }).tags).toEqual(["react"]);
    expect(parseSearch({ tag: ["ＲＥＡＣＴ", "vite"] }).tags).toEqual(["react", "vite"]);
  });

  it("同じタグは1つにまとめ、空は使わない", () => {
    expect(parseSearch({ tag: ["React", "react", ""] }).tags).toEqual(["react"]);
  });

  it("5つまでは通り、6つは 400", () => {
    expect(parseSearch({ tag: ["a", "b", "c", "d", "e"] }).tags).toHaveLength(5);
    expect(errorOf(() => parseSearch({ tag: ["a", "b", "c", "d", "e", "f"] }))).toMatchObject({ status: 400 });
  });
});

describe("日付の範囲（日本時間）", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  // ES-03
  it.each(["UTC", "America/New_York", "Asia/Tokyo"])("1月10日〜1月10日は、UTC の 1/9 15:00 から 1/10 15:00 の前まで（TZ=%s）", (tz) => {
    process.env.TZ = tz;
    const s = parseSearch({ from: "2027-01-10", to: "2027-01-10" });
    expect(s.startsFrom?.toISOString()).toBe("2027-01-09T15:00:00.000Z");
    expect(s.startsBefore?.toISOString()).toBe("2027-01-10T15:00:00.000Z");
  });

  it("片方だけでもよい", () => {
    expect(parseSearch({ from: "2027-01-10" })).toMatchObject({ startsBefore: undefined });
    expect(parseSearch({ to: "2027-01-31" }).startsFrom).toBeUndefined();
    expect(parseSearch({ to: "2027-01-31" }).startsBefore?.toISOString()).toBe("2027-01-31T15:00:00.000Z");
  });

  it("ない日付は読めない", () => {
    expect(jstDayStart("2027-02-29")).toBeUndefined();
    expect(jstDayStart("2028-02-29")?.toISOString()).toBe("2028-02-28T15:00:00.000Z");
  });
});

describe("形がおかしい条件", () => {
  // ES-04
  it.each([
    [{ from: "2027-13-01" }],
    [{ from: "2027-02-30" }],
    [{ from: "abc" }],
    [{ to: "2027-1-1" }],
    [{ from: "2027-01-11", to: "2027-01-10" }],
    [{ format: "HYBRID" }],
    [{ sort: "old" }],
    [{ available: "yes" }],
    [{ past: "true" }],
    [{ q: ["a", "b"] }],
    [{ category: ["a", "b"] }],
  ])("%j は 400", (query) => {
    expect(errorOf(() => parseSearch(query))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
  });

  it("空の値は、送られなかったのと同じ", () => {
    expect(parseSearch({ q: "", category: "", from: "", format: "", sort: "", available: "", past: "" })).toEqual({
      words: [],
      category: undefined,
      tags: [],
      startsFrom: undefined,
      startsBefore: undefined,
      format: undefined,
      available: false,
      past: false,
      order: "start",
    });
  });
});

describe("並べ替えと過去のイベント", () => {
  it.each([
    [{}, "start"],
    [{ sort: "start" }, "start"],
    [{ sort: "new" }, "new"],
    [{ sort: "popular" }, "popular"],
  ])("%j の並べ替えは %s", (query, order) => {
    expect(parseSearch(query).order).toBe(order);
  });

  // ES-05
  it("過去のイベントでは、並べ替えと空きありを使わない", () => {
    expect(parseSearch({ past: "1", sort: "popular", available: "1" })).toMatchObject({
      past: true,
      order: "past",
      available: false,
    });
  });

  it("ほかの条件は、過去のイベントでもそのまま使う", () => {
    expect(parseSearch({ past: "1", q: "React", category: "web", format: "ONLINE" })).toMatchObject({
      words: ["React"],
      category: "web",
      format: "ONLINE",
    });
  });
});
