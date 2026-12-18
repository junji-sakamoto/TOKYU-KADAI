// やり取りの入力の決まり(機能一覧 3.2、画面設計 14章、機能定義書 08)。
// 段階8から、サーバーも同じ決まりを使う
import { z } from "zod";
import { countChars, trimAll } from "./text";

/** 前後の空白を除いてから、1〜max 文字 */
function text(max: number, empty: string, tooLong: (n: number) => string) {
  return z
    .string()
    .transform(trimAll)
    .superRefine((v, ctx) => {
      if (v.length === 0) ctx.addIssue({ code: "custom", message: empty });
      else if (countChars(v) > max) ctx.addIssue({ code: "custom", message: tooLong(countChars(v)) });
    });
}

export const questionSchema = z.object({
  body: text(500, "質問を入力してください", () => "質問は500文字以内で入力してください"),
});

export const answerSchema = z.object({
  answer: text(1000, "答えを入力してください", () => "答えは1000文字以内で入力してください"),
});

const subject = text(100, "題を入力してください", () => "題は100文字以内で入力してください");
const body = text(2000, "本文を入力してください", (n) => `本文は2000文字以内にしてください（今は${n}文字）`);

export const announcementSchema = z.object({ title: subject, body });

export const inquirySchema = z.object({
  category: z.enum(["BUG", "REQUEST", "OTHER"], { error: "種類を選んでください" }),
  subject,
  body,
});

export const replySchema = z.object({
  body: text(2000, "返信を入力してください", (n) => `返信は2000文字以内にしてください（今は${n}文字）`),
});

export const feedbackSchema = z.object({
  rating: z.coerce
    .number({ error: "星を選んでください" })
    .int("星を選んでください")
    .min(1, "星を選んでください")
    .max(5, "星を選んでください"),
  comment: z
    .string()
    .transform(trimAll)
    .superRefine((v, ctx) => {
      if (countChars(v) > 500) ctx.addIssue({ code: "custom", message: `感想は500文字以内にしてください（今は${countChars(v)}文字）` });
    }),
});

export type QuestionValues = z.input<typeof questionSchema>;
export type AnswerValues = z.input<typeof answerSchema>;
export type AnnouncementValues = z.input<typeof announcementSchema>;
export type InquiryValues = z.input<typeof inquirySchema>;
export type ReplyValues = z.input<typeof replySchema>;
export type FeedbackValues = z.input<typeof feedbackSchema>;

export const INQUIRY_CATEGORY_LABEL = { BUG: "不具合", REQUEST: "要望", OTHER: "その他" } as const;
export const INQUIRY_STATUS_LABEL = { OPEN: "未対応", IN_PROGRESS: "対応中", CLOSED: "完了" } as const;
