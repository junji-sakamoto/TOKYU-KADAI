// 日時の変換と表示(機能一覧 3.3)。
// サーバーとのやり取りは ISO 8601(UTC)、画面での入力と表示は日本時間。
// パソコンの時間帯の設定にかかわらず日本時間で扱うため、Date の getHours() などを直接使わず、
// 必ず @date-fns/tz の TZDate を通す。
import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";
import { ja } from "date-fns/locale";

export const TIME_ZONE = "Asia/Tokyo";

/** ISO 8601 の文字列を、日本時間の日時として読む */
export function toJst(iso: string | Date): TZDate {
  return new TZDate(new Date(iso).getTime(), TIME_ZONE);
}

/** 今を日本時間で */
export function nowJst(): TZDate {
  return TZDate.tz(TIME_ZONE);
}

/** TZDate などを、UTC の ISO 8601 の文字列にする(TZDate の toISOString は +09:00 を付けるため) */
export function toIsoUtc(date: Date): string {
  return new Date(date.getTime()).toISOString();
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * 入力欄(datetime-local)の値 "2027-01-10T10:00" を、日本時間として読み、UTC の ISO にする。
 * 形がおかしいときは null
 */
export function jstLocalToIso(local: string): string | null {
  const m = LOCAL_PATTERN.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const date = new TZDate(y, mo - 1, d, h, mi, 0, 0, TIME_ZONE);
  // 2月30日のような、ない日付を弾く(Date は繰り上げてしまう)
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return toIsoUtc(date);
}

/** UTC の ISO を、入力欄(datetime-local)に入れる日本時間の値にする */
export function isoToJstLocal(iso: string): string {
  return format(toJst(iso), "yyyy-MM-dd'T'HH:mm");
}

/** 日本時間の日付 "2027-01-10" を、その日の 0:00(日本時間)の UTC の ISO にする */
export function jstDateStartIso(date: string): string | null {
  return jstLocalToIso(`${date}T00:00`);
}

/**
 * 日付の範囲(日本時間)を、UTC の [始まり, 終わり) にする(データ設計 4.5)。
 * 「1月10日〜1月12日」は、1月10日 0:00 から 1月13日 0:00 の前まで
 */
export function jstDateRangeToUtc(
  from?: string,
  to?: string,
): { gte?: string; lt?: string } {
  const range: { gte?: string; lt?: string } = {};
  if (from) range.gte = jstDateStartIso(from) ?? undefined;
  if (to) {
    const start = jstDateStartIso(to);
    if (start) range.lt = toIsoUtc(addDays(toJst(start), 1));
  }
  return range;
}

/** UTC の ISO の日本時間の日付 "2027-01-10" */
export function jstDateKey(iso: string): string {
  return format(toJst(iso), "yyyy-MM-dd");
}

function dayLabel(date: TZDate, withYear: boolean): string {
  return format(date, withYear ? "yyyy年M月d日(EEE)" : "M月d日(EEE)", {
    locale: ja,
  });
}

/** 時刻 "10:00"、"0:30" */
export function formatTime(iso: string): string {
  return format(toJst(iso), "H:mm");
}

/** 日時 "2027年1月10日(日) 10:00" */
export function formatDateTime(iso: string): string {
  return `${dayLabel(toJst(iso), true)} ${formatTime(iso)}`;
}

/** 一覧の日時 "2027/01/02 13:05"(参加者の一覧、CSV) */
export function formatShort(iso: string): string {
  return format(toJst(iso), "yyyy/MM/dd HH:mm");
}

/**
 * 開催の日時(画面設計 4章)。
 * "1月10日(日) 10:00〜12:00"。今年(日本時間)でなければ年も出す。
 * 日をまたぐときは、終わりの日付も出す: "1月10日(日) 23:30〜1月11日(月) 0:30"
 */
export function formatRange(
  startIso: string,
  endIso: string,
  now: Date = new Date(),
): string {
  const start = toJst(startIso);
  const end = toJst(endIso);
  const thisYear = toJst(now).getFullYear();
  const withYear = start.getFullYear() !== thisYear;
  const head = `${dayLabel(start, withYear)} ${formatTime(startIso)}`;
  if (jstDateKey(startIso) === jstDateKey(endIso)) {
    return `${head}〜${formatTime(endIso)}`;
  }
  const endWithYear = end.getFullYear() !== start.getFullYear();
  return `${head}〜${dayLabel(end, endWithYear)} ${formatTime(endIso)}`;
}
