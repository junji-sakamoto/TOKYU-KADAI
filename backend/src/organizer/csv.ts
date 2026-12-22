// 参加者の CSV（docs/機能定義書/05_主催者の画面.md 4.3。観点表 02 OGS-03〜05）。
// 画面の試作（frontend/src/lib/csv.ts）と同じ決まりで作る
import { formatJstMinute } from "../common/jst.js";

/** 先頭に付ける BOM。Excel に「この文字は UTF-8」と知らせ、文字化けを防ぐ */
export const BOM = "\uFEFF";

const HEADER = ["表示名", "状態", "申し込んだ日時", "キャンセルした日時"];

export type CsvParticipant = { displayName: string; registeredAt: Date; canceledAt: Date | null };

/**
 * 1つの値を CSV の形にする。
 * - = + - @ で始まる値は、先頭に ' を付ける。Excel が式として動かさないため（CSV インジェクションの対策）。
 *   タブと CR で始まる値も、Excel が前の空白を飛ばして式と読むことがあるので同じにする
 * - " , 改行を含む値は " で囲み、" は "" にする
 */
export function escapeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** 申し込み中の人、キャンセルした人の順に並べた CSV。参加者が0人なら見出しの行だけ（機能定義書 05 5章） */
export function participantsCsv(registered: CsvParticipant[], canceled: CsvParticipant[]): string {
  const rows = [
    HEADER,
    ...registered.map((p) => [p.displayName, "申し込み中", formatJstMinute(p.registeredAt), ""]),
    ...canceled.map((p) => [
      p.displayName,
      "キャンセル",
      formatJstMinute(p.registeredAt),
      p.canceledAt ? formatJstMinute(p.canceledAt) : "",
    ]),
  ];
  return `${BOM}${rows.map((row) => row.map(escapeCell).join(",")).join("\r\n")}\r\n`;
}
