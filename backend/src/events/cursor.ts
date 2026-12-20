// 一覧の続きの印（docs/機能定義書/02_イベント.md 7章）。最後の1件の並べ替えの値と ID を、base64url の文字にする。
// 画面は中身を気にせず、そのまま次の頼みに付けて送る
import { ApiError } from "../common/api-error.js";

export type Cursor = { startsAt: Date; id: bigint };

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ID = /^[1-9]\d{0,17}$/;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify([cursor.startsAt.toISOString(), String(cursor.id)])).toString("base64url");
}

/** 読めない印は 400（観点表 02 EVS-16） */
export function decodeCursor(value: string): Cursor {
  const invalid = () => new ApiError(400, "BAD_REQUEST", "続きの印が正しくありません");
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalid();
  const [startsAt, id] = parsed as unknown[];
  if (typeof startsAt !== "string" || !ISO.test(startsAt) || typeof id !== "string" || !ID.test(id)) throw invalid();
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) throw invalid();
  return { startsAt: date, id: BigInt(id) };
}
