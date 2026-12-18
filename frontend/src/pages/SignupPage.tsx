import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { ApiError, errorMessage } from "../api/types";
import { ME_KEY } from "../auth/use-me";
import { FormField } from "../components/FormField";
import { signupSchema, type SignupValues } from "../schemas/auth";

/** S-2 新規登録(F-01) */
export function SignupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { inviteCode: "", email: "", displayName: "", password: "", passwordConfirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    setFailure(null);
    try {
      const me = await api.auth.signup(v);
      queryClient.setQueryData(ME_KEY, me);
      navigate("/", { replace: true });
    } catch (e) {
      // 項目ごとのエラーは、その欄の下に出す
      if (e instanceof ApiError && e.fields) {
        for (const [name, messages] of Object.entries(e.fields))
          form.setError(name as keyof SignupValues, { message: messages[0] }, { shouldFocus: true });
      } else setFailure(errorMessage(e));
    }
  });

  const field = (name: keyof SignupValues, label: string, type: string, autoComplete: string, hint?: string) => (
    <FormField label={label} hint={hint} error={errors[name]?.message} required>
      {(p) => <input {...p} {...form.register(name)} type={type} autoComplete={autoComplete} className="input" />}
    </FormField>
  );

  return (
    <>
      <title>新規登録 | イベント予約管理</title>
      <h1 className="mt-2 text-center text-slate-600">新規登録</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        {field("inviteCode", "招待コード", "text", "off", "講師または主催者から受け取ったコード")}
        {field("email", "メールアドレス", "email", "email")}
        {field("displayName", "表示名", "text", "nickname", "30文字まで。ほかの人に見えます")}
        {field("password", "パスワード", "password", "new-password", "8〜72文字。英字と数字を両方含めてください")}
        {field("passwordConfirm", "パスワード（確認）", "password", "new-password")}
        {failure && (
          <p role="alert" className="text-sm text-red-700">
            {failure}
          </p>
        )}
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? "送信中…" : "登録する"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        アカウントをお持ちの方は
        <Link to="/login" className="ml-1 text-indigo-700 underline">
          ログイン
        </Link>
      </p>
      {/* 試作の見本。本物の形(VITE_API_MODE=real)では出さない */}
      {api.demo && (
        <aside className="mt-6 rounded border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-xs text-amber-900">
          試作の招待コード（ダミー）：<strong>{api.demo.hints.inviteCode}</strong>
        </aside>
      )}
    </>
  );
}
