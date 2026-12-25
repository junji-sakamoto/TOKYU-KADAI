// 問い合わせの入力の決まり（docs/機能定義書/08_やり取り.md 4.3）。画面の frontend/src/schemas/communication.ts とそろえる
import { z } from "zod";
import { bodyField, subjectField } from "../announcements/announcements.schemas.js";
import { sentence } from "../common/validate.js";

export const INQUIRY_STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;

export const inquirySchema = z.object({
  category: z.enum(["BUG", "REQUEST", "OTHER"], { error: "種類を選んでください" }),
  subject: subjectField,
  body: bodyField,
});

export const replySchema = z.object({
  body: sentence(2000, "返信を入力してください", (n) => `返信は2000文字以内にしてください（今は${n}文字）`),
});

export const statusSchema = z.object({ status: z.enum(INQUIRY_STATUSES, { error: "状態を選んでください" }) });
