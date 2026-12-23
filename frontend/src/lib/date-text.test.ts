import { describe, expect, it } from "vitest";
import { parseDateText } from "./date-text";

// 手で入れた日付の読み取り(CR-007、CR-009。docs/テスト設計/05_画面の部品.md UI-25、UI-45)
describe("parseDateText", () => {
  it("区切りのある形は今までどおり読む", () => {
    expect(parseDateText("2027/1/15")).toBe("2027-01-15");
    expect(parseDateText("2027-01-15")).toBe("2027-01-15");
    expect(parseDateText(" 2027/03/01 ")).toBe("2027-03-01");
  });

  it("6けた(年・月1けた・日1けた)と8けたの数字だけでも読む", () => {
    expect(parseDateText("202731")).toBe("2027-03-01");
    expect(parseDateText("20270301")).toBe("2027-03-01");
    expect(parseDateText("20271231")).toBe("2027-12-31");
    expect(parseDateText("20280229")).toBe("2028-02-29"); // うるう年
  });

  it("全角の数字や区切りでも読む", () => {
    expect(parseDateText("２０２７３１")).toBe("2027-03-01");
    expect(parseDateText("２０２７／１／１５")).toBe("2027-01-15");
  });

  it("7けた・ない日・読めない形は null", () => {
    expect(parseDateText("2027111")).toBeNull(); // 1月11日とも11月1日とも読める
    expect(parseDateText("2027312")).toBeNull();
    expect(parseDateText("202701")).toBeNull(); // 0月1日
    expect(parseDateText("202730")).toBeNull(); // 3月0日
    expect(parseDateText("20270230")).toBeNull();
    expect(parseDateText("20270229")).toBeNull();
    expect(parseDateText("20271301")).toBeNull();
    expect(parseDateText("20273")).toBeNull();
    expect(parseDateText("2027/2/29")).toBeNull();
    expect(parseDateText("2027/13/01")).toBeNull();
    expect(parseDateText("1月15日")).toBeNull();
    expect(parseDateText("")).toBeNull();
  });
});
