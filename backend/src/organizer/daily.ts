// 日ごとの申込数を、0件の日も入れて並べる（docs/機能定義書/05_主催者の画面.md 4.4。観点表 02 OGS-06）
import { jstDateKey, nextDateKey } from "../common/jst.js";

export type DailyCount = { date: string; count: number };

/**
 * 公開した日（下書きなら作った日）から、今日か開始の日の早いほうまでを、日本時間の日付で1日ずつ並べる。
 * 数のない日は 0。終わりが始まりより前（ありえないが、時刻がずれたとき）は、始まりの1日だけにする
 */
export function fillDaily(from: Date, until: Date, counts: Map<string, number>): DailyCount[] {
  const last = jstDateKey(until);
  const days: DailyCount[] = [];
  let date = jstDateKey(from);
  do {
    days.push({ date, count: counts.get(date) ?? 0 });
    date = nextDateKey(date);
  } while (date <= last);
  return days;
}
