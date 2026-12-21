import { describe, expect, it } from "vitest";
import { filterCount, parseEventQuery, toSearchParams } from "./event-query";

const parse = (s: string) => parseEventQuery(new URLSearchParams(s));

describe("探す条件と URL", () => {
  it("URL から条件を読む", () => {
    expect(parse("q=React&category=study&tag=a&tag=b&from=2027-01-10&to=2027-01-12&format=ONLINE&available=1&sort=new&past=1")).toEqual({
      query: {
        q: "React",
        category: "study",
        tag: ["a", "b"],
        from: "2027-01-10",
        to: "2027-01-12",
        format: "ONLINE",
        available: true,
        sort: "new",
        past: true,
      },
      dropped: false,
    });
  });

  it("形のおかしい条件は捨て、捨てたことを返す", () => {
    expect(parse("from=2027/01/10&format=HYBRID&sort=price")).toEqual({ query: {}, dropped: true });
  });

  it("ない日付と、逆の範囲も捨てる(サーバーと同じ決まり。段階3)", () => {
    expect(parse("from=2027-02-30")).toEqual({ query: {}, dropped: true });
    expect(parse("from=2027-01-11&to=2027-01-10&q=a")).toEqual({ query: { q: "a" }, dropped: true });
    expect(parse("from=2027-01-10&to=2027-01-10")).toEqual({ query: { from: "2027-01-10", to: "2027-01-10" }, dropped: false });
  });

  it("初めの値(開始の早い順)は、捨てたことにしない", () => {
    expect(parse("sort=start")).toEqual({ query: {}, dropped: false });
  });

  it("タグは5つまで、言葉は100文字まで", () => {
    const { query } = parse(`q=${"あ".repeat(120)}&tag=1&tag=2&tag=3&tag=4&tag=5&tag=6`);
    expect(query.q).toHaveLength(100);
    expect(query.tag).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("条件から URL を作り、読み直すと同じになる", () => {
    const query = { q: "勉強会", tag: ["react"], from: "2027-01-10", available: true, sort: "popular" as const };
    const params = toSearchParams(query);
    expect(params.toString()).toBe("q=%E5%8B%89%E5%BC%B7%E4%BC%9A&tag=react&from=2027-01-10&available=1&sort=popular");
    expect(parseEventQuery(params).query).toEqual(query);
  });

  it("初めの並べ方は URL に書かない", () => {
    expect(toSearchParams({ sort: "start" }).toString()).toBe("");
  });

  it("絞り込みの数(日付の範囲は1つと数える。言葉と並べ方は数えない)", () => {
    expect(filterCount({ q: "x", sort: "new" })).toBe(0);
    expect(filterCount({ category: "a", tag: ["x", "y"], from: "2027-01-01", to: "2027-01-02", format: "VENUE", available: true })).toBe(6);
  });
});
