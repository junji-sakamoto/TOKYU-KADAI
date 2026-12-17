// 参加者の CSV(機能定義書 05 4.3)。本番ではサーバーが作る。試作では画面で作る
import type { Participant } from "../api/types";
import { formatShort } from "./datetime";

/** Excel が式として動かさないよう、= + - @ で始まる値の先頭に ' を付ける(CSV インジェクションの対策) */
export function escapeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** 先頭に BOM を付けた UTF-8 の CSV。Excel で開いても文字化けしない */
export function participantsCsv(registered: Participant[], canceled: Participant[]): string {
  const rows = [
    ["表示名", "状態", "申し込んだ日時", "キャンセルした日時"],
    ...registered.map((p) => [p.user.displayName, "申し込み中", formatShort(p.registeredAt), ""]),
    ...canceled.map((p) => [p.user.displayName, "キャンセル", formatShort(p.registeredAt), p.canceledAt ? formatShort(p.canceledAt) : ""]),
  ];
  return `﻿${rows.map((r) => r.map(escapeCell).join(",")).join("\r\n")}\r\n`;
}
