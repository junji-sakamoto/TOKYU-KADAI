// 新規登録・ログイン・プロフィールの入力の決まり（docs/機能一覧.md 3.2、docs/画面設計.md 14章）。
// 画面の frontend/src/schemas/auth.ts と、境目と文言をそろえる（観点表 04 SC-01、SC-02）
import { z } from "zod";
import { fitsColumn, trimAll } from "../common/text.js";
import { text } from "../common/validate.js";

const PASSWORD_LENGTH = "パスワードは8文字以上、72文字以内で入力してください";

export const emailField = text()
  .transform(trimAll)
  .pipe(
    z
      .string()
      .min(1, "メールアドレスを入力してください")
      .max(255, "メールアドレスは255文字以内で入力してください")
      .pipe(z.email("メールアドレスの形式が正しくありません")),
  )
  // 大文字・小文字だけ違うものを同じとみなすため、小文字にそろえる（データ設計 2.2）
  .transform((email) => email.toLowerCase());

export const displayNameField = text()
  .transform(trimAll)
  .refine((value) => value.length > 0, "表示名を入力してください")
  .refine((value) => fitsColumn(value, 30), "表示名は30文字以内で入力してください");

/** 自己紹介。前後の空白を除き、空なら null にする */
export const bioField = text()
  .transform(trimAll)
  .refine((value) => fitsColumn(value, 200), "自己紹介は200文字以内で入力してください")
  .transform((value) => (value.length > 0 ? value : null));

// パスワードは半角だけなので、文字数とバイト数が同じ。bcrypt が扱える 72バイトに収まる（機能定義書 01 4.1）
const passwordField = text().pipe(
  z
    .string()
    .min(8, PASSWORD_LENGTH)
    .max(72, PASSWORD_LENGTH)
    .regex(/^[\x21-\x7e]+$/, "パスワードには半角の英数字と記号だけが使えます")
    .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "パスワードには英字と数字を両方含めてください"),
);

/** 新規登録（招待コードは、この前に確かめる。auth.service.ts） */
export const registerSchema = z.object({
  email: emailField,
  displayName: displayNameField,
  password: passwordField,
});

const LOGIN_BLANK = "メールアドレスとパスワードを入力してください";

export const loginSchema = z.object({
  email: text()
    .transform(trimAll)
    .pipe(z.string().min(1, LOGIN_BLANK))
    .transform((email) => email.toLowerCase()),
  password: text().pipe(z.string().min(1, LOGIN_BLANK)),
});

/** プロフィール。知らない項目（email など）は無視する（観点表 03 PR-02） */
export const profileSchema = z.object({
  displayName: displayNameField,
  bio: bioField,
});
