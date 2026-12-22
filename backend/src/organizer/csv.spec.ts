// 参加者の CSV（docs/テスト設計/02_サービス.md 段階5 OGS-03〜05）
import { describe, expect, it } from "vitest";
import { BOM, escapeCell, participantsCsv } from "./csv.js";

const at = (iso: string) => new Date(iso);

describe("participantsCsv", () => {
  // OGS-03
  it("先頭が BOM、見出しの行、日本時間の日時、改行は CRLF", () => {
    const csv = participantsCsv(
      [{ displayName: "鈴木一郎", registeredAt: at("2027-01-02T04:05:00.000Z"), canceledAt: null }],
      [
        {
          displayName: "佐藤花子",
          registeredAt: at("2027-01-01T15:00:00.000Z"),
          canceledAt: at("2027-01-02T14:59:59.999Z"),
        },
      ],
    );
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "表示名,状態,申し込んだ日時,キャンセルした日時",
      "鈴木一郎,申し込み中,2027/01/02 13:05,",
      // UTC の 15:00 は、日本時間の次の日の 0:00
      "佐藤花子,キャンセル,2027/01/02 00:00,2027/01/02 23:59",
      "",
    ]);
    // BOM は1つだけ
    expect(Buffer.from(csv, "utf8").subarray(0, 4)).toEqual(Buffer.from([0xef, 0xbb, 0xbf, 0xe8]));
  });

  // OGS-05
  it("参加者が0人なら、見出しの行だけ", () => {
    expect(participantsCsv([], [])).toBe(`${BOM}表示名,状態,申し込んだ日時,キャンセルした日時\r\n`);
  });
});

describe("escapeCell", () => {
  // OGS-04
  it.each([
    ["=1+1", "'=1+1"],
    ["+81", "'+81"],
    ["-1", "'-1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1+1", "'\t=1+1"],
    ["a,b", '"a,b"'],
    ['言う"こと"', '"言う""こと"""'],
    ["一行目\n二行目", '"一行目\n二行目"'],
    ['=HYPERLINK("http://x","y")', `"'=HYPERLINK(""http://x"",""y"")"`],
    ["ふつうの名前", "ふつうの名前"],
    ["途中の=は そのまま", "途中の=は そのまま"],
  ])("%j → %j", (value, expected) => {
    expect(escapeCell(value)).toBe(expected);
  });
});
