// イベントの入力の決まり（docs/機能一覧.md 3.2、docs/画面設計.md 14章。観点表 02 EI）。
// 画面の frontend/src/schemas/event.ts と、境目と文言をそろえる。
// 項目ごとの決まり（eventFields）と、項目をまたぐ決まり（checkWhole）に分ける。
// 直すとき（PATCH）は、送られた項目だけを eventFields で確かめ、今の値と合わせてから checkWhole で全体を確かめる
import { z } from "zod";
import { ApiError } from "../common/api-error.js";
import { countChars, fitsColumn, trimAll } from "../common/text.js";
import { text } from "../common/validate.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TAGS = 5;

/** UTC の ISO 8601（例 2027-01-10T01:00:00.000Z）。時間帯の付かない形や +09:00 は受け付けない（機能一覧 3.3） */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

/** 日時の項目。空なら「〜を入力してください」、形が違えば「〜の形式が正しくありません」 */
function dateField(label: string) {
  return text().transform((value, ctx) => {
    if (value === "") {
      ctx.addIssue({ code: "custom", message: `${label}を入力してください` });
      return z.NEVER;
    }
    const date = new Date(value);
    if (!ISO_UTC.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) {
      ctx.addIssue({ code: "custom", message: `${label}の形式が正しくありません` });
      return z.NEVER;
    }
    return date;
  });
}

/** 空でもよい文字。前後の空白を除き、空なら null */
const optionalText = z.preprocess(
  (value) => value ?? "",
  z.string({ error: "文字で入力してください" }).transform((value) => {
    const trimmed = trimAll(value);
    return trimmed.length > 0 ? trimmed : null;
  }),
);

/** タグの正規化（データ設計 2.5）。NFKC で全角英数字を半角にし、小文字にする */
export function normalizeTag(tag: string): string {
  return trimAll(tag.normalize("NFKC")).toLowerCase();
}

const tagsField = z.preprocess(
  (value) => value ?? [],
  z
    .array(z.string({ error: "タグは文字で入力してください" }), { error: "タグの形式が正しくありません" })
    .transform((tags, ctx) => {
      const normalized = tags.map(normalizeTag);
      const message = tagsError(normalized);
      if (message) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return normalized;
    }),
);

/** タグの決まり（機能一覧 3.2）。画面の tagError と同じ文言 */
function tagsError(tags: string[]): string | null {
  if (tags.length > MAX_TAGS) return "タグは5つまでです";
  for (const tag of tags) {
    if (tag.length === 0) return "タグを入力してください";
    if (!fitsColumn(tag, 20)) return "タグは20文字以内で入力してください";
    if (/[\s#]/.test(tag)) return "タグに空白と # は使えません";
  }
  if (new Set(tags).size !== tags.length) return "同じタグがすでにあります";
  return null;
}

const CAPACITY_MESSAGE = "定員は1〜1000の数で入力してください";

/** 項目ごとの決まり。知らない項目（organizerId など）は捨てる（観点表 02 EVS-01） */
export const eventFields = z.object({
  title: text()
    .transform(trimAll)
    .refine((value) => value.length > 0, "タイトルを入力してください")
    .refine((value) => fitsColumn(value, 100), "タイトルは100文字以内で入力してください"),
  description: text()
    .transform(trimAll)
    .refine((value) => value.length > 0, "説明を入力してください")
    .refine((value) => countChars(value) <= 5000, "説明は5000文字以内にしてください"),
  categoryId: z
    .number({ error: "カテゴリを選んでください" })
    .int("カテゴリを選んでください")
    .positive("カテゴリを選んでください")
    .max(2_147_483_647, "カテゴリを選んでください"),
  tags: tagsField,
  startsAt: dateField("開始の日時"),
  endsAt: dateField("終了の日時"),
  // 送られない・空・null は「締め切りなし」（開始の日時にする）
  deadlineAt: z.preprocess((value) => (value === "" || value === undefined ? null : value), dateField("締め切り").nullable()),
  format: z.enum(["VENUE", "ONLINE"], { error: "開催形式を選んでください" }),
  venue: optionalText,
  onlineUrl: optionalText,
  capacity: z.number({ error: CAPACITY_MESSAGE }).int(CAPACITY_MESSAGE).min(1, CAPACITY_MESSAGE).max(1000, CAPACITY_MESSAGE),
});

/** 作るとき。publish が true なら公開中、false なら下書きで作る（機能定義書 02 4.1） */
export const createEventSchema = eventFields.extend({
  publish: z.boolean({ error: "送られたデータの形が正しくありません" }),
});

/** 直すとき。送られた項目だけ（PATCH。機能定義書 02 4.4、観点表 02 EI-08） */
export const updateEventSchema = eventFields.partial();

export type EventFields = z.infer<typeof eventFields>;

/** 全体を確かめたあとの、保存する形 */
export type EventData = Omit<EventFields, "deadlineAt"> & { deadlineAt: Date };

/** 参加用の URL は https:// で始まる URL（機能一覧 3.2）。正規表現ではなく URL として読んで確かめる */
function isHttpsUrl(value: string): boolean {
  if (value.length > 500 || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value.toLowerCase().startsWith("https://") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * 項目をまたぐ決まりを確かめ、保存する形にする。だめなら 400 VALIDATION_FAILED と項目ごとの文言。
 * - 締め切りが空なら開始の日時にする（データ設計 2.6）
 * - 会場の形なら URL を、オンラインの形なら会場を空にする（機能定義書 02 4.1）
 */
export function checkWhole(v: EventFields): EventData {
  const fields: Record<string, string[]> = {};
  const issue = (name: string, message: string) => (fields[name] ??= []).push(message);

  const diff = v.endsAt.getTime() - v.startsAt.getTime();
  if (diff <= 0) issue("endsAt", "終了の日時は、開始より後にしてください");
  else if (diff > SEVEN_DAYS_MS) issue("endsAt", "開催の期間は7日以内にしてください");

  if (v.deadlineAt && v.deadlineAt.getTime() > v.startsAt.getTime()) {
    issue("deadlineAt", "締め切りは、開始の日時より前にしてください");
  }

  if (v.format === "VENUE") {
    if (!v.venue) issue("venue", "会場を入力してください");
    else if (!fitsColumn(v.venue, 200)) issue("venue", "会場は200文字以内で入力してください");
  } else if (!v.onlineUrl) {
    issue("onlineUrl", "参加用の URL を入力してください");
  } else if (!isHttpsUrl(v.onlineUrl)) {
    issue("onlineUrl", "URL は https:// で始まる形で入力してください");
  }

  if (Object.keys(fields).length > 0) throw new ApiError(400, "VALIDATION_FAILED", "入力に問題があります", fields);

  return {
    ...v,
    deadlineAt: v.deadlineAt ?? v.startsAt,
    venue: v.format === "VENUE" ? v.venue : null,
    onlineUrl: v.format === "ONLINE" ? v.onlineUrl : null,
  };
}
