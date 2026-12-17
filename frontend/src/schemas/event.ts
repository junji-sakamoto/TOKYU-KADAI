// イベントの作成・編集の入力の決まり(機能一覧 3.2、画面設計 14章)。
// 画面の入力欄の値(文字)をチェックし、サーバーへ送る形(EventInput)に直す
import { z } from "zod";
import type { EventInput } from "../api/types";
import { jstLocalToIso } from "../lib/datetime";
import { countChars, trimAll } from "./text";

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

/** タグの正規化(データ設計 2.5)。NFKC で全角英数字を半角にし、小文字にする */
export function normalizeTag(tag: string): string {
  return trimAll(tag).normalize("NFKC").toLowerCase();
}

export function tagError(tag: string, current: string[]): string | null {
  const t = normalizeTag(tag);
  if (!t) return null;
  if (current.length >= 5) return "タグは5つまでです";
  if (countChars(t) > 20) return "タグは20文字以内で入力してください";
  if (/[\s#]/.test(t)) return "タグに空白と # は使えません";
  if (current.includes(t)) return "同じタグがすでにあります";
  return null;
}

export type EventFormValues = {
  title: string;
  categoryId: string;
  tags: string[];
  startsAt: string;
  endsAt: string;
  deadlineAt: string;
  format: "VENUE" | "ONLINE";
  venue: string;
  onlineUrl: string;
  capacity: string;
  description: string;
};

type Options = {
  /** 今(サーバーでは、サーバーの時刻) */
  now: Date;
  /** 作るとき・公開するときは、開始が今より後であること */
  requireFutureStart: boolean;
  /** 編集のときの、今の参加者数 */
  registeredCount?: number;
};

export function eventFormSchema({ now, requireFutureStart, registeredCount = 0 }: Options) {
  return z
    .object({
      title: z
        .string()
        .transform(trimAll)
        .refine((v) => v.length > 0, "タイトルを入力してください")
        .refine((v) => countChars(v) <= 100, "タイトルは100文字以内で入力してください"),
      categoryId: z.string().min(1, "カテゴリを選んでください"),
      tags: z.array(z.string()).max(5, "タグは5つまでです"),
      startsAt: z.string(),
      endsAt: z.string(),
      deadlineAt: z.string(),
      format: z.enum(["VENUE", "ONLINE"]),
      venue: z.string().transform(trimAll),
      onlineUrl: z.string().transform(trimAll),
      capacity: z.string(),
      description: z
        .string()
        .transform(trimAll)
        .refine((v) => v.length > 0, "説明を入力してください"),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });

      const len = countChars(v.description);
      if (len > 5000) issue("description", `説明は5000文字以内にしてください（今は${len}文字）`);

      const start = v.startsAt ? jstLocalToIso(v.startsAt) : null;
      const end = v.endsAt ? jstLocalToIso(v.endsAt) : null;
      if (!v.startsAt) issue("startsAt", "開始の日時を入力してください");
      else if (!start) issue("startsAt", "開始の日時の形式が正しくありません");
      else if (requireFutureStart && Date.parse(start) <= now.getTime())
        issue("startsAt", "開始の日時は、今より後にしてください");

      if (!v.endsAt) issue("endsAt", "終了の日時を入力してください");
      else if (!end) issue("endsAt", "終了の日時の形式が正しくありません");
      else if (start) {
        const diff = Date.parse(end) - Date.parse(start);
        if (diff <= 0) issue("endsAt", "終了の日時は、開始より後にしてください");
        else if (diff > SEVEN_DAYS) issue("endsAt", "開催の期間は7日以内にしてください");
      }

      if (v.deadlineAt) {
        const deadline = jstLocalToIso(v.deadlineAt);
        if (!deadline) issue("deadlineAt", "締め切りの形式が正しくありません");
        else if (start && Date.parse(deadline) > Date.parse(start))
          issue("deadlineAt", "締め切りは、開始の日時より前にしてください");
      }

      if (v.format === "VENUE") {
        if (!v.venue) issue("venue", "会場を入力してください");
        else if (countChars(v.venue) > 200) issue("venue", "会場は200文字以内で入力してください");
      } else {
        if (!v.onlineUrl) issue("onlineUrl", "参加用の URL を入力してください");
        else if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(v.onlineUrl) || v.onlineUrl.length > 500)
          issue("onlineUrl", "URL は https:// で始まる形で入力してください");
      }

      const capacity = Number(v.capacity);
      if (!/^\d+$/.test(v.capacity) || capacity < 1 || capacity > 1000)
        issue("capacity", "定員は1〜1000の数で入力してください");
      else if (capacity < registeredCount)
        issue("capacity", `定員は、今の参加者数（${registeredCount}人）より少なくできません`);
    });
}

/** チェックが済んだ入力を、サーバーへ送る形にする */
export function toEventInput(v: EventFormValues): EventInput {
  const venue = trimAll(v.venue);
  const onlineUrl = trimAll(v.onlineUrl);
  return {
    title: trimAll(v.title),
    description: trimAll(v.description),
    categoryId: Number(v.categoryId),
    tags: v.tags,
    startsAt: jstLocalToIso(v.startsAt)!,
    endsAt: jstLocalToIso(v.endsAt)!,
    deadlineAt: v.deadlineAt ? jstLocalToIso(v.deadlineAt) : null,
    format: v.format,
    venue: v.format === "VENUE" ? venue : null,
    onlineUrl: v.format === "ONLINE" ? onlineUrl : null,
    capacity: Number(v.capacity),
  };
}
