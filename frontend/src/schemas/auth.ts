// 新規登録・ログイン・プロフィールの入力の決まり(機能一覧 3.2、画面設計 14章)。
// 段階1から、サーバーも同じ決まりを使う
import { z } from "zod";
import { countChars, trimAll } from "./text";

const email = z
  .string()
  .transform(trimAll)
  .pipe(
    z
      .string()
      .min(1, "メールアドレスを入力してください")
      .max(255, "メールアドレスは255文字以内で入力してください")
      .email("メールアドレスの形式が正しくありません"),
  );

export const displayName = z
  .string()
  .transform(trimAll)
  .refine((v) => v.length > 0, "表示名を入力してください")
  .refine((v) => countChars(v) <= 30, "表示名は30文字以内で入力してください");

export const bio = z
  .string()
  .refine((v) => countChars(v) <= 200, "自己紹介は200文字以内で入力してください");

const password = z
  .string()
  .min(8, "パスワードは8文字以上、72文字以内で入力してください")
  .max(72, "パスワードは8文字以上、72文字以内で入力してください")
  .regex(/^[\x21-\x7e]+$/, "パスワードには半角の英数字と記号だけが使えます")
  .refine(
    (v) => /[A-Za-z]/.test(v) && /\d/.test(v),
    "パスワードには英字と数字を両方含めてください",
  );

export const loginSchema = z.object({
  email: z.string().min(1, "メールアドレスとパスワードを入力してください"),
  password: z.string().min(1, "メールアドレスとパスワードを入力してください"),
});

export const signupSchema = z
  .object({
    inviteCode: z
      .string()
      .transform(trimAll)
      .pipe(z.string().min(1, "招待コードを入力してください")),
    email,
    displayName,
    password,
    passwordConfirm: z.string(),
  })
  .refine((v) => v.password === v.passwordConfirm, {
    path: ["passwordConfirm"],
    message: "パスワードが一致しません",
  });

export const profileSchema = z.object({ displayName, bio });

export type LoginValues = z.input<typeof loginSchema>;
export type SignupValues = z.input<typeof signupSchema>;
export type ProfileValues = z.input<typeof profileSchema>;
