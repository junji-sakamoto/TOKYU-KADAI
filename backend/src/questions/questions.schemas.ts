// 質問と答えの入力の決まり（docs/機能定義書/08_やり取り.md 4.1）。画面の frontend/src/schemas/communication.ts と、境目と文言をそろえる
import { z } from "zod";
import { sentence } from "../common/validate.js";

export const questionSchema = z.object({
  body: sentence(500, "質問を入力してください", () => "質問は500文字以内で入力してください"),
});

export const answerSchema = z.object({
  answer: sentence(1000, "答えを入力してください", () => "答えは1000文字以内で入力してください"),
});
