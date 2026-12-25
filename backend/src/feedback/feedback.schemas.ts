// アンケートの入力の決まり（docs/機能定義書/08_やり取り.md 4.4）。画面の frontend/src/schemas/communication.ts とそろえる
import { z } from "zod";
import { countChars, fitsColumn, trimAll } from "../common/text.js";
import { text } from "../common/validate.js";

const RATING = "星を選んでください";

export const feedbackSchema = z.object({
  rating: z.number({ error: RATING }).int(RATING).min(1, RATING).max(5, RATING),
  /** 感想。前後の空白を除き、空なら null */
  comment: text()
    .transform(trimAll)
    .superRefine((value, ctx) => {
      if (!fitsColumn(value, 500)) {
        ctx.addIssue({ code: "custom", message: `感想は500文字以内にしてください（今は${countChars(value)}文字）` });
      }
    })
    .transform((value) => (value.length > 0 ? value : null)),
});
