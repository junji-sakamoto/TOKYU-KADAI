import { z } from "zod";
import { ApiError } from "./api-error.js";

/**
 * 文字の項目。送られなかった（undefined、null）ときは空の文字として扱い、「〜を入力してください」の文言を出す。
 * 文字でないもの（数など）は「文字で入力してください」
 */
export function text() {
  return z.preprocess((value) => value ?? "", z.string({ error: "文字で入力してください" }));
}

/**
 * 送られた本文を、決まり（zod）で確かめる。だめなら 400 VALIDATION_FAILED と、項目ごとの文言（fields）を返す
 * （docs/機能定義書/01_新規登録とログイン.md 7.1）。本文が JSON のまとまり（オブジェクト）でなければ 400 BAD_REQUEST
 */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
  }
  const result = schema.safeParse(body);
  if (result.success) return result.data;

  const fields: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const name = String(issue.path[0] ?? "");
    if (!name) throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
    const messages = (fields[name] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  throw new ApiError(400, "VALIDATION_FAILED", "入力に問題があります", fields);
}
