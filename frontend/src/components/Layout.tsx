import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../api";
import { ME_KEY, useMe } from "../auth/use-me";
import { notificationText, UNREAD_KEY } from "../lib/notifications";
import { HINT } from "../lib/button-hints";
import { Tooltip } from "./Tooltip";
import { useToast } from "./toast-context";

const NAV = [
  { to: "/", label: "探す", icon: "🔍", end: true, hint: HINT.navSearch },
  { to: "/calendar", label: "カレンダー", icon: "📅", hint: HINT.navCalendar },
  { to: "/me/registrations", label: "参加予定", icon: "🎫", hint: HINT.navRegistrations },
  { to: "/me/events", label: "主催", icon: "★", hint: HINT.navOrganizing },
];

/** ベル(未読の数)。0 のときは数を出さない。100 以上は「99+」(画面設計 4章) */
function Bell() {
  const unread = useQuery({ queryKey: UNREAD_KEY, queryFn: api.notifications.unreadCount });
  const n = unread.data ?? 0;
  const shown = n > 99 ? "99+" : String(n);
  // 読み上げの名前は、見えない文字(sr-only)と見えている数を合わせた「通知（未読 3 件）」。
  // aria-label で名前を付けると、見えている数(3、99+)が名前と別物になり、音声で操作する人が押せない
  // (見やすさの点検 label-content-name-mismatch。段階6で直した)
  return (
    <Tooltip text={HINT.bell} side="bottom" align="end">
      <Link to="/notifications" className="relative rounded-full p-2 text-xl hover:bg-slate-100">
        <span aria-hidden="true">🔔</span>
        <span className="sr-only">{n > 0 ? "通知（未読 " : "通知"}</span>
        {n > 0 && (
          <>
            <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold text-white">
              {shown}
            </span>
            <span className="sr-only"> 件）</span>
          </>
        )}
      </Link>
    </Tooltip>
  );
}

function UserMenu({ name, id, isOperator }: { name: string; id: string; isOperator: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  const logout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // サーバーにつながらなくても、画面ではログアウトした状態にする(ログインしたままに見せない。UI-11)
    } finally {
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, null);
      navigate("/login", { replace: true });
    }
  };
  return (
    <div ref={ref} className="relative">
      <Tooltip text={HINT.menu} side="bottom" align="end">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-slate-100"
        >
          <span className="hidden md:inline">{name}</span>
          <span className="md:hidden" aria-hidden="true">☰</span>
          <span className="sr-only md:hidden">メニュー</span>
          <span aria-hidden="true" className="hidden md:inline">▾</span>
        </button>
      </Tooltip>
      {open && (
        <ul role="menu" className="absolute right-0 z-40 mt-1 w-44 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          <li role="none">
            <Link role="menuitem" to={`/users/${id}`} onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-slate-100">
              プロフィール
            </Link>
          </li>
          <li role="none">
            <Link role="menuitem" to="/inquiries" onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-slate-100">
              問い合わせ
            </Link>
          </li>
          {isOperator && <OperatorMenuItem onClick={() => setOpen(false)} />}
          <li role="none">
            <button role="menuitem" type="button" onClick={logout} className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-100">
              ログアウト
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

/** 運営者だけに出す「運営（未対応の数）」(画面設計 4章)。決めるのはサーバー */
function OperatorMenuItem({ onClick }: { onClick: () => void }) {
  const open = useQuery({
    queryKey: ["operator", "inquiries", "OPEN", "count"],
    queryFn: async () => (await api.operator.inquiries("OPEN")).counts.OPEN,
  });
  return (
    <li role="none">
      <Link role="menuitem" to="/operator/inquiries" onClick={onClick} className="block px-4 py-2 text-sm hover:bg-slate-100">
        運営{open.data ? `（未対応 ${open.data}件）` : ""}
      </Link>
    </li>
  );
}

/**
 * リアルタイムの通知を受け取り、ベルの数とお知らせを変える(機能定義書 06 4.1)。
 * つなぎ直したら、切れていたあいだの通知を取りこぼさないよう、未読の数と通知の一覧を読み直す
 */
function useRealtimeNotifications() {
  const queryClient = useQueryClient();
  const toast = useToast();
  useEffect(
    () =>
      api.notifications.subscribe((n, unreadCount) => {
        queryClient.setQueryData(UNREAD_KEY, unreadCount);
        void queryClient.invalidateQueries({ queryKey: ["notifications", "list"] });
        void queryClient.invalidateQueries({ queryKey: ["events"] });
        void queryClient.invalidateQueries({ queryKey: ["organizer"] });
        void queryClient.invalidateQueries({ queryKey: ["inquiries"] });
        if (n.type === "ANNOUNCEMENT") void queryClient.invalidateQueries({ queryKey: ["announcements", n.event?.id] });
        toast(`🔔 ${notificationText(n)}`);
      }, () => {
        void queryClient.invalidateQueries({ queryKey: UNREAD_KEY });
        void queryClient.invalidateQueries({ queryKey: ["notifications", "list"] });
      }),
    [queryClient, toast],
  );
}

/** ログインしたあとの画面の枠。見出し、スマートフォンの下のボタン、イベントを作るボタン */
export function Layout() {
  const me = useMe().data!;
  useRealtimeNotifications();
  // 書く画面では、入力欄や「送る」のボタンにかぶるので「＋」を出さない
  const { pathname } = useLocation();
  const editing = /\/(new|edit|feedback)$/.test(pathname);

  return (
    <div className="min-h-dvh pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Link to="/" className="mr-2 shrink-0 text-lg font-bold">
            <span aria-hidden="true">📅 </span>イベント予約管理
          </Link>
          <nav aria-label="メイン" className="hidden flex-1 gap-1 md:flex">
            {NAV.map((n) => (
              <Tooltip key={n.to} text={n.hint} side="bottom">
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `rounded px-3 py-1.5 text-sm ${isActive ? "bg-indigo-50 font-bold text-indigo-800" : "text-slate-700 hover:bg-slate-100"}`
                  }
                >
                  {n.label}
                </NavLink>
              </Tooltip>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <span className="hidden md:inline-flex">
              <Tooltip text={HINT.createEvent} side="bottom">
                <Link to="/events/new" className="btn-primary">
                  ＋ イベントを作る
                </Link>
              </Tooltip>
            </span>
            <Bell />
            <UserMenu name={me.displayName} id={me.id} isOperator={me.isOperator} />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </div>

      {/* スマートフォン：右下に浮かべた「＋」と、下のボタン(画面設計 4章) */}
      {!editing && (
        <span className="fixed right-4 bottom-20 z-30 md:hidden">
          <Tooltip text={HINT.createEvent} align="end">
            <Link
              to="/events/new"
              aria-label="イベントを作る"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-3xl text-white shadow-lg"
            >
              <span aria-hidden="true">＋</span>
            </Link>
          </Tooltip>
        </span>
      )}
      <nav aria-label="メイン（スマートフォン）" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden">
        {[...NAV, { to: "/notifications", label: "通知", icon: "🔔", hint: HINT.bell }].map((n, i, all) => (
          // 左の端は左ぞろえ、右の端は右ぞろえにして、画面からはみ出さないようにする
          <Tooltip key={n.to} text={n.hint} align={i === 0 ? "start" : i === all.length - 1 ? "end" : "center"} className="w-full">
            <NavLink
              to={n.to}
              end={"end" in n ? n.end : false}
              className={({ isActive }) =>
                `flex w-full flex-col items-center py-2 text-xs ${isActive ? "font-bold text-indigo-700" : "text-slate-600"}`
              }
            >
              <span aria-hidden="true" className="text-lg">{n.icon}</span>
              {n.label}
            </NavLink>
          </Tooltip>
        ))}
      </nav>
    </div>
  );
}
