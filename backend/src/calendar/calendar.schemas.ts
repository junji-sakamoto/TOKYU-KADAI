// カレンダーの期間の指定（docs/機能定義書/07_カレンダー.md 7章。観点表 02 CLS）。
// 画面（FullCalendar）は、日本時間で決めた期間の始まりと終わりを、ISO 8601（UTC）で送る
import { z } from "zod";
import { ApiError } from "../common/api-error.js";
import { DAY_MS } from "../common/jst.js";

/** 1回に頼める期間の長さ。月の表示は6週（42日）出す */
export const MAX_RANGE_DAYS = 42;

export type CalendarScope = "all" | "mine";
export type CalendarQuery = { from: Date; to: Date; scope: CalendarScope };

const invalid = () => new ApiError(400, "BAD_REQUEST", "カレンダーの期間の指定が正しくありません");

const query = z.object({
  // 時差（Z や +09:00）の付いた日時だけを受け取る。時差がないと、どの国の時刻か決まらないため
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  scope: z.preprocess((value) => value ?? "all", z.enum(["all", "mine"])),
});

/** URL の ?from=…&to=…&scope=… を確かめる。形が違う、始まりが終わりより後、42日より長いときは 400 */
export function parseCalendarQuery(raw: unknown): CalendarQuery {
  const result = query.safeParse(raw);
  if (!result.success) throw invalid();
  const from = new Date(result.data.from);
  const to = new Date(result.data.to);
  const span = to.getTime() - from.getTime();
  if (span <= 0 || span > MAX_RANGE_DAYS * DAY_MS) throw invalid();
  return { from, to, scope: result.data.scope };
}
