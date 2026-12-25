// お知らせの入力の決まり（docs/機能定義書/08_やり取り.md 4.2）。画面の frontend/src/schemas/communication.ts とそろえる
import { z } from "zod";
import { sentence } from "../common/validate.js";

/** 題（お知らせと問い合わせで同じ） */
export const subjectField = sentence(100, "題を入力してください", () => "題は100文字以内で入力してください");

/** 本文（お知らせと問い合わせで同じ） */
export const bodyField = sentence(2000, "本文を入力してください", (n) => `本文は2000文字以内にしてください（今は${n}文字）`);

export const announcementSchema = z.object({ title: subjectField, body: bodyField });
