// 一覧の続きの印（docs/機能定義書/02_イベント.md 7章、03_探す.md 4.3）。
// 並べ替えの種類、最後の1件の並べ替えの値、ID を、base64url の文字にする。
// 画面は中身を気にせず、そのまま次の頼みに付けて送る
import { ApiError } from "../common/api-error.js";
import type { EventOrder } from "./search.js";

/** 並べ替えの種類。イベントのものに、古い順（質問、運営者の問い合わせの一覧）を足したもの */
export type CursorOrder = EventOrder | "oldest";

/** 日時で並べる種類（開始の早い順、新しく作られた順、過去、古い順）と、数で並べる種類（申込の多い順） */
export type Cursor =
  | { order: Exclude<CursorOrder, "popular">; at: Date; id: bigint }
  | { order: "popular"; count: number; id: bigint };

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ID = /^[1-9]\d{0,17}$/;
const ORDERS: readonly CursorOrder[] = ["start", "new", "popular", "past", "oldest"];

export function encodeCursor(cursor: Cursor): string {
  const value = cursor.order === "popular" ? cursor.count : cursor.at.toISOString();
  return Buffer.from(JSON.stringify([cursor.order, value, String(cursor.id)])).toString("base64url");
}

/**
 * 読めない印は 400（観点表 02 EVS-16）。
 * 印の並べ替えが、今の並べ替えと違うときも 400（並べ替えを変えたら、印は捨てて最初から読む。観点表 02 ES-07）
 */
export function decodeCursor(value: string, expected: CursorOrder): Cursor {
  const invalid = () => new ApiError(400, "BAD_REQUEST", "続きの印が正しくありません");
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 3) throw invalid();
  const [order, sortValue, id] = parsed as unknown[];
  if (!ORDERS.includes(order as CursorOrder) || order !== expected) throw invalid();
  if (typeof id !== "string" || !ID.test(id)) throw invalid();

  if (order === "popular") {
    if (typeof sortValue !== "number" || !Number.isInteger(sortValue) || sortValue < 0) throw invalid();
    return { order, count: sortValue, id: BigInt(id) };
  }
  if (typeof sortValue !== "string" || !ISO.test(sortValue)) throw invalid();
  const at = new Date(sortValue);
  if (Number.isNaN(at.getTime())) throw invalid();
  return { order: order as Exclude<CursorOrder, "popular">, at, id: BigInt(id) };
}

/** 続きの印。なければ null。文字でない（?cursor=a&cursor=b など）ときと、並べ替えが合わないときも 400 */
export function readCursor(value: unknown, order: CursorOrder): Cursor | null {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string") throw new ApiError(400, "BAD_REQUEST", "続きの印が正しくありません");
  return decodeCursor(value, order);
}

/** やり取りの一覧（質問、問い合わせ、感想）で、1回に返す件数（機能一覧 3.6） */
export const MESSAGE_PAGE_SIZE = 20;

type ByCreated = { createdAt: Date; id: bigint };

/** 作った日時で並べる一覧の、印より後ろの条件。印がなければ条件なし */
export function afterCreated(cursor: Cursor | null) {
  if (!cursor) return {};
  if (cursor.order !== "new" && cursor.order !== "oldest") throw new Error("並べ替えと印の種類が合いません");
  const range = (value: Date | bigint) => (cursor.order === "new" ? { lt: value } : { gt: value });
  return {
    OR: [{ createdAt: range(cursor.at) as { lt?: Date; gt?: Date } }, { createdAt: cursor.at, id: range(cursor.id) as { lt?: bigint; gt?: bigint } }],
  };
}

/** 1件多く読んだ行を、20件と、続きの印に分ける */
export function splitPage<T extends ByCreated>(rows: T[], order: "new" | "oldest"): { rows: T[]; nextCursor: string | null } {
  const shown = rows.slice(0, MESSAGE_PAGE_SIZE);
  const last = shown.at(-1);
  return {
    rows: shown,
    nextCursor: rows.length > MESSAGE_PAGE_SIZE && last ? encodeCursor({ order, at: last.createdAt, id: last.id }) : null,
  };
}
