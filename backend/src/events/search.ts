// 探す条件（docs/機能定義書/03_探す.md 4章、7章。観点表 02 ES）。
// URL の ?q=… をそのまま受け取り、形を確かめてから、リポジトリに渡す形にする。
// 画面の frontend/src/lib/event-query.ts と決まりをそろえる（画面は、形がおかしい条件を外してから送る）
import { z } from "zod";
import { ApiError } from "../common/api-error.js";
import { countChars, trimAll } from "../common/text.js";
import { normalizeTag } from "./events.schemas.js";

/** 並べ替え。past は「過去のイベント」（開始の新しい順。sort は使わない） */
export type EventOrder = "start" | "new" | "popular" | "past";

/** リポジトリに渡す、確かめたあとの条件 */
export type EventSearch = {
  /** キーワードの言葉（5つまで）。すべてを、タイトルか説明に含むもの */
  words: string[];
  /** カテゴリの slug */
  category?: string;
  /** すべてを持つもの（正規化済み） */
  tags: string[];
  /** 開始の日時が、この時刻と同じかそれより後 */
  startsFrom?: Date;
  /** 開始の日時が、この時刻より前 */
  startsBefore?: Date;
  format?: "VENUE" | "ONLINE";
  /** 席が残っていて、締め切り前のもの */
  available: boolean;
  /** 終わったイベント */
  past: boolean;
  order: EventOrder;
};

const MAX_WORDS = 5;
const MAX_TAGS = 5;
const MAX_Q_CHARS = 100;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 日本時間は UTC より9時間進んでいる。日本には夏時間がないので、いつも9時間でよい */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const invalid = () => new ApiError(400, "BAD_REQUEST", "検索の条件が正しくありません");

/** 1つだけ送る条件。同じ名前が2つ以上（?q=a&q=b）なら断る。空の文字は送られなかったのと同じ */
const single = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().optional(),
);

/** 日本時間の日付 "2027-01-10" を、その日の 0:00（日本時間）の UTC の時刻にする。ない日付は undefined */
export function jstDayStart(value: string): Date | undefined {
  const match = DATE.exec(value);
  if (!match) return undefined;
  const [, y, m, d] = match.map(Number);
  const utc = Date.UTC(y, m - 1, d);
  // 2027-02-30 などは、Date.UTC が次の月に繰り上げるので、元の日付と比べて見分ける
  if (new Date(utc).toISOString().slice(0, 10) !== value) return undefined;
  return new Date(utc - JST_OFFSET_MS);
}

const searchQuery = z.object({
  q: single,
  category: single,
  tag: z.preprocess(
    (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
    z.array(z.string()),
  ),
  from: single,
  to: single,
  format: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["VENUE", "ONLINE"]).optional()),
  available: z.preprocess((value) => (value === "" ? undefined : value), z.literal("1").optional()),
  sort: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["start", "new", "popular"]).optional()),
  past: z.preprocess((value) => (value === "" ? undefined : value), z.literal("1").optional()),
});

/** キーワードを言葉に分ける。前後の空白を除き、空白（全角も）で区切る。6つ目からは使わない */
export function splitWords(q: string | undefined): string[] {
  const trimmed = trimAll(q ?? "");
  if (trimmed === "") return [];
  return trimmed.split(/\s+/).slice(0, MAX_WORDS);
}

/**
 * URL の条件を確かめ、リポジトリに渡す形にする。形がおかしければ 400 BAD_REQUEST（機能定義書 03 4.2）。
 * 続きの印（cursor）は、ここでは見ない（並べ替えが決まってから、サービスで読む）
 */
export function parseSearch(query: unknown): EventSearch {
  const result = searchQuery.safeParse(query ?? {});
  if (!result.success) throw invalid();
  const v = result.data;

  if (v.q !== undefined && countChars(trimAll(v.q)) > MAX_Q_CHARS) throw invalid();

  const tags = [...new Set(v.tag.map(normalizeTag).filter((tag) => tag !== ""))];
  if (tags.length > MAX_TAGS) throw invalid();

  const startsFrom = v.from === undefined ? undefined : jstDayStart(v.from);
  const toStart = v.to === undefined ? undefined : jstDayStart(v.to);
  if ((v.from !== undefined && !startsFrom) || (v.to !== undefined && !toStart)) throw invalid();
  if (startsFrom && toStart && startsFrom > toStart) throw invalid();

  const past = v.past === "1";
  return {
    words: splitWords(v.q),
    category: v.category,
    tags,
    startsFrom,
    // to の日の次の日の 0:00（日本時間）より前まで
    startsBefore: toStart && new Date(toStart.getTime() + DAY_MS),
    format: v.format,
    // 過去のイベントでは、空きありと並べ替えを使わない（機能定義書 03 4.4）
    available: !past && v.available === "1",
    past,
    order: past ? "past" : (v.sort ?? "start"),
  };
}
