// ダミーと本物の切り替えの値(docs/テスト設計/04_画面のロジック.md AP-11、14)
import { describe, expect, it } from "vitest";
import { parseApiMode } from "./mode";

describe("parseApiMode", () => {
  it.each(["mock", "real"] as const)("%s はそのまま", (value) => {
    expect(parseApiMode(value)).toBe(value);
  });

  // AP-11
  it.each([undefined, ""])("書かないときは mock(%o)", (value) => {
    expect(parseApiMode(value)).toBe("mock");
  });

  // AP-14
  it.each(["Real", "test", "MOCK", " real"])("決めていない値はエラーにする(%o)", (value) => {
    expect(() => parseApiMode(value)).toThrow(/mock.*real/);
  });
});
