// 一覧の続きの印（docs/機能定義書/02_イベント.md 7章、03_探す.md 4.3）。
// 並べ替えの種類、最後の1件の並べ替えの値、ID を、base64url の文字にする。
// 画面は中身を気にせず、そのまま次の頼みに付けて送る
import { ApiError } from "../common/api-error.js";
import type { EventOrder } from "./search.js";

/** 日時で並べる種類（開始の早い順、新しく作られた順、過去）と、数で並べる種類（申込の多い順） */
export type Cursor =
  | { order: Exclude<EventOrder, "popular">; at: Date; id: bigint }
  | { order: "popular"; count: number; id: bigint };

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ID = /^[1-9]\d{0,17}$/;
const ORDERS: readonly EventOrder[] = ["start", "new", "popular", "past"];

export function encodeCursor(cursor: Cursor): string {
  const value = cursor.order === "popular" ? cursor.count : cursor.at.toISOString();
  return Buffer.from(JSON.stringify([cursor.order, value, String(cursor.id)])).toString("base64url");
}

/**
 * 読めない印は 400（観点表 02 EVS-16）。
 * 印の並べ替えが、今の並べ替えと違うときも 400（並べ替えを変えたら、印は捨てて最初から読む。観点表 02 ES-07）
 */
export function decodeCursor(value: string, expected: EventOrder): Cursor {
  const invalid = () => new ApiError(400, "BAD_REQUEST", "続きの印が正しくありません");
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 3) throw invalid();
  const [order, sortValue, id] = parsed as unknown[];
  if (!ORDERS.includes(order as EventOrder) || order !== expected) throw invalid();
  if (typeof id !== "string" || !ID.test(id)) throw invalid();

  if (order === "popular") {
    if (typeof sortValue !== "number" || !Number.isInteger(sortValue) || sortValue < 0) throw invalid();
    return { order, count: sortValue, id: BigInt(id) };
  }
  if (typeof sortValue !== "string" || !ISO.test(sortValue)) throw invalid();
  const at = new Date(sortValue);
  if (Number.isNaN(at.getTime())) throw invalid();
  return { order: order as Exclude<EventOrder, "popular">, at, id: BigInt(id) };
}
