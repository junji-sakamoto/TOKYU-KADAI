import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../api";
import { ME_KEY, useMe } from "../auth/use-me";
import { notificationText, UNREAD_KEY } from "../lib/notifications";
import { DemoPanel } from "./DemoPanel";
import { useToast } from "./toast-context";

const NAV = [
  { to: "/", label: "探す", icon: "🔍", end: true },
  { to: "/calendar", label: "カレンダー", icon: "📅" },
  { to: "/me/registrations", label: "参加予定", icon: "🎫" },
  { to: "/me/events", label: "主催", icon: "★" },
];

/** ベル(未読の数)。0 のときは数を出さない。100 以上は「99+」(画面設計 4章) */
function Bell() {
  const unread = useQuery({ queryKey: UNREAD_KEY, queryFn: api.notifications.unreadCount });
  const n = unread.data ?? 0;
  return (
    <Link
      to="/notifications"
      aria-label={n > 0 ? `通知（未読 ${n}件）` : "通知"}
      className="relative rounded-full p-2 text-xl hover:bg-slate-100"
    >
      <span aria-hidden="true">🔔</span>
      {n > 0 && (
        <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold text-white">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}

function UserMenu({ name, id }: { name: string; id: string }) {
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
    await api.auth.logout();
    queryClient.clear();
    queryClient.setQueryData(ME_KEY, null);
    navigate("/login");
  };
  return (
    <div ref={ref} className="relative">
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
      {open && (
        <ul role="menu" className="absolute right-0 z-40 mt-1 w-44 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          <li role="none">
            <Link role="menuitem" to={`/users/${id}`} onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-slate-100">
              プロフィール
            </Link>
          </li>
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

/** リアルタイムの通知を受け取り、ベルの数とお知らせを変える(機能定義書 06 4.1) */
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
        toast(`🔔 ${notificationText(n)}`);
      }),
    [queryClient, toast],
  );
}

/** ログインしたあとの画面の枠。見出し、スマートフォンの下のボタン、イベントを作るボタン */
export function Layout() {
  const me = useMe().data!;
  useRealtimeNotifications();
  // 作る・直す画面では、入力欄にかぶるので「＋」を出さない
  const { pathname } = useLocation();
  const editing = pathname === "/events/new" || pathname.endsWith("/edit");

  return (
    <div className="min-h-dvh pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Link to="/" className="mr-2 shrink-0 text-lg font-bold">
            <span aria-hidden="true">📅 </span>イベント予約
          </Link>
          <nav aria-label="メイン" className="hidden flex-1 gap-1 md:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `rounded px-3 py-1.5 text-sm ${isActive ? "bg-indigo-50 font-bold text-indigo-800" : "text-slate-700 hover:bg-slate-100"}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Link to="/events/new" className="btn-primary hidden md:inline-flex">
              ＋ イベントを作る
            </Link>
            <Bell />
            <UserMenu name={me.displayName} id={me.id} />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </div>

      {/* スマートフォン：右下に浮かべた「＋」と、下のボタン(画面設計 4章) */}
      {!editing && (
        <Link
          to="/events/new"
          aria-label="イベントを作る"
          className="fixed right-4 bottom-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-3xl text-white shadow-lg md:hidden"
        >
          <span aria-hidden="true">＋</span>
        </Link>
      )}
      <nav aria-label="メイン（スマートフォン）" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden">
        {[...NAV, { to: "/notifications", label: "通知", icon: "🔔" }].map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={"end" in n ? n.end : false}
            className={({ isActive }) =>
              `flex flex-col items-center py-2 text-xs ${isActive ? "font-bold text-indigo-700" : "text-slate-600"}`
            }
          >
            <span aria-hidden="true" className="text-lg">{n.icon}</span>
            {n.label}
          </NavLink>
        ))}
      </nav>

      {/* 試作のデモの操作盤。VITE_DEMO=false のときは出さない */}
      {import.meta.env.VITE_DEMO !== "false" && <DemoPanel />}
    </div>
  );
}
