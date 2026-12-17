import { describe, expect, it } from "vitest";
import { escapeCell, participantsCsv } from "./csv";

describe("CSV の値", () => {
  it("ふつうの値はそのまま", () => {
    expect(escapeCell("山田太郎")).toBe("山田太郎");
  });

  it("式として動く値の先頭に ' を付ける(CSV インジェクションの対策)", () => {
    expect(escapeCell("=1+1")).toBe("'=1+1");
    expect(escapeCell("+81")).toBe("'+81");
    expect(escapeCell("-2")).toBe("'-2");
    expect(escapeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCell("\tx")).toBe("'\tx");
  });

  it("カンマ、引用符、改行を含む値は \" で囲む", () => {
    expect(escapeCell("a,b")).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell("1行目\n2行目")).toBe('"1行目\n2行目"');
    expect(escapeCell("=A1,B1")).toBe(`"'=A1,B1"`);
  });
});

describe("参加者の CSV", () => {
  const user = (displayName: string) => ({ id: "1", displayName });

  it("BOM、見出し、日本時間の日時、CRLF", () => {
    const csv = participantsCsv(
      [{ user: user("山田太郎"), registeredAt: "2027-01-09T15:05:00.000Z", canceledAt: null }],
      [{ user: user("=佐藤"), registeredAt: "2027-01-09T00:00:00.000Z", canceledAt: "2027-01-09T01:00:00.000Z" }],
    );
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "表示名,状態,申し込んだ日時,キャンセルした日時",
      "山田太郎,申し込み中,2027/01/10 00:05,",
      "'=佐藤,キャンセル,2027/01/09 09:00,2027/01/09 10:00",
      "",
    ]);
  });
});
