import { describe, expect, it } from "vitest";
import { countChars, fitsColumn, trimAll } from "./text.js";

describe("文字数と空白", () => {
  it("全角・半角・絵文字を1文字と数える", () => {
    expect(countChars("abc")).toBe(3);
    expect(countChars("あいう")).toBe(3);
    expect(countChars("👨‍👩‍👧")).toBe(1);
  });

  it("見た目の文字数とコードポイントの数の両方で、列に入るかを確かめる", () => {
    expect(fitsColumn("あいう", 3)).toBe(true);
    expect(fitsColumn("あいうえ", 3)).toBe(false);
    // 家族の絵文字は見た目では1文字だが、コードポイントは5つ
    expect(fitsColumn("👨‍👩‍👧", 4)).toBe(false);
  });

  it("前後の全角の空白、タブ、改行も除き、間の空白は残す", () => {
    expect(trimAll("　 山田 太郎\t\n")).toBe("山田 太郎");
    expect(trimAll("　　")).toBe("");
  });

  it("空白をたくさん並べた入力でも、すぐに終わる（CodeQL の js/polynomial-redos）", () => {
    const input = "\t".repeat(100_000) + "x" + "\t".repeat(100_000) + "y";
    const start = performance.now();
    expect(trimAll(input)).toBe(input.slice(100_000));
    expect(performance.now() - start).toBeLessThan(100);
  });
});
