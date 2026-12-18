import { Navigate, Outlet, useLocation } from "react-router";
import { errorMessage } from "../api/types";
import { useMe } from "./use-me";

function AuthPending({ error }: { error: Error | null }) {
  return (
    <main className="px-6 py-16 text-center text-slate-600">
      {error ? (
        <>
          {/* サーバーが付けたエラー番号があれば、文言に付けて出す(問い合わせのときに使う) */}
          <p role="alert">{errorMessage(error)}</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-secondary mt-4">
            再読み込み
          </button>
        </>
      ) : (
        <p>読み込み中…</p>
      )}
    </main>
  );
}

/**
 * ログインが要る画面(F-06)。ログインしていなければ S-1 へ移す。
 * 開こうとしていた画面を覚えておき、ログインしたら開く
 */
export function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending || me.isError) return <AuthPending error={me.error} />;
  if (!me.data) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

/**
 * ログインの前の画面(S-1、S-2)。ログイン済みなら、開こうとしていた画面(なければ S-3)へ。
 * ログインに成功すると、ログインの画面より先にここが動くので、ここでも開こうとしていた画面に移す(AC-1-5)
 */
export function GuestOnly() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending || me.isError) return <AuthPending error={me.error} />;
  if (me.data) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from?.startsWith("/") && !from.startsWith("//") ? from : "/"} replace />;
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
        <p className="text-center text-xl font-bold">
          <span aria-hidden="true">📅 </span>イベント予約管理
        </p>
        <Outlet />
      </div>
    </main>
  );
}
