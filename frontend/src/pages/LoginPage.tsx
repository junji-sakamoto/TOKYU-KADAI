import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../api";
import { errorMessage } from "../api/types";
import { ME_KEY } from "../auth/use-me";
import { FormField } from "../components/FormField";
import { loginSchema, type LoginValues } from "../schemas/auth";

/** S-1 ログイン(F-02) */
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const hints = api.demo?.hints;
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    setFailure(null);
    try {
      const me = await api.auth.login(v.email, v.password);
      queryClient.setQueryData(ME_KEY, me);
      // ログインの前に開こうとしていた画面を開く
      navigate(from, { replace: true });
    } catch (e) {
      setFailure(errorMessage(e));
    }
  });

  const blankError = errors.email?.message ?? errors.password?.message;

  return (
    <>
      <title>ログイン | イベント予約管理</title>
      <h1 className="mt-2 text-center text-slate-600">ログイン</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <FormField label="メールアドレス">
          {(p) => <input {...p} {...form.register("email")} type="email" autoComplete="email" className="input" />}
        </FormField>
        <FormField label="パスワード">
          {(p) => <input {...p} {...form.register("password")} type="password" autoComplete="current-password" className="input" />}
        </FormField>
        {(failure || blankError) && (
          <p role="alert" className="text-sm text-red-700">
            {failure ?? blankError}
          </p>
        )}
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? "送信中…" : "ログイン"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        アカウントをお持ちでない方は
        <Link to="/signup" className="ml-1 text-indigo-700 underline">
          新規登録
        </Link>
      </p>
      {/* 試作の見本。本物の形(VITE_API_MODE=real)では出さない */}
      {hints && (
        <aside className="mt-6 rounded border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-bold">試作のデモ用アカウント（ダミー）</p>
          <ul className="mt-1 space-y-0.5">
            {hints.accounts.map((a) => (
              <li key={a.email}>
                {a.email}（{a.note ? `${a.name}・${a.note}` : a.name}）
              </li>
            ))}
          </ul>
          <p className="mt-1">パスワードはどれも {hints.password}</p>
          <button
            type="button"
            className="btn-secondary mt-2 w-full py-1 text-xs"
            onClick={() => {
              form.setValue("email", hints.accounts[0].email);
              form.setValue("password", hints.password);
            }}
          >
            {hints.accounts[0].name}で入力する
          </button>
        </aside>
      )}
    </>
  );
}
