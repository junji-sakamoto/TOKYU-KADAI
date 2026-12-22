// 日本時間の日付と日時（データは UTC で持ち、日本時間で見せる。docs/データ設計.md 1章）。
// 日本には夏時間がないので、UTC にいつも9時間を足せばよい

/** 日本時間は UTC より9時間進んでいる */
export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** 日本時間の日付 "2027-01-02" */
export function jstDateKey(at: Date): string {
  return new Date(at.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 日本時間の日時を、分まで "2027/01/02 13:05" の形にする（CSV。機能定義書 05 4.3） */
export function formatJstMinute(at: Date): string {
  const iso = new Date(at.getTime() + JST_OFFSET_MS).toISOString();
  return `${iso.slice(0, 10).replaceAll("-", "/")} ${iso.slice(11, 16)}`;
}

/** 日付 "2027-01-02" の次の日 "2027-01-03"（日付だけを数えるので、時刻と時差は関係ない） */
export function nextDateKey(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + DAY_MS).toISOString().slice(0, 10);
}
