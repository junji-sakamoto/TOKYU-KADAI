import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { useEffect } from "react";
import { Link } from "react-router";
import { api } from "../api";
import type { NotificationItem } from "../api/types";
import { InfiniteList } from "../components/InfiniteList";
import { notificationLink, notificationText, UNREAD_KEY } from "../lib/notifications";

const ICON: Record<NotificationItem["type"], string> = {
  REGISTRATION_CONFIRMED: "✅",
  NEW_REGISTRATION: "🙋",
  REGISTRATION_CANCELED: "↩️",
  EVENT_CANCELED: "⛔",
  EVENT_UPDATED: "✏️",
  REMINDER: "⏰",
  QUESTION_POSTED: "❓",
  QUESTION_ANSWERED: "💬",
  ANNOUNCEMENT: "📣",
  INQUIRY_REPLIED: "📨",
};

/** S-9 通知(F-50、F-51、F-55)。開いたら、表示した通知を既読にする */
export function NotificationsPage() {
  const queryClient = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: ["notifications", "list"],
    queryFn: ({ pageParam }) => api.notifications.list(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const unreadIds = (list.data?.pages ?? []).flatMap((p) => p.items).filter((n) => !n.read).map((n) => n.id).join(",");
  useEffect(() => {
    if (!unreadIds) return;
    // 太字のまま少し見せてから既読にする
    const timer = setTimeout(async () => {
      const count = await api.notifications.markRead(unreadIds.split(","));
      queryClient.setQueryData(UNREAD_KEY, count);
    }, 1500);
    return () => clearTimeout(timer);
  }, [unreadIds, queryClient]);

  return (
    <main>
      <title>通知 | イベント予約管理</title>
      <h1 className="text-2xl font-bold">通知</h1>
      <div className="mt-4">
        <InfiniteList
          query={list}
          endText=""
          empty={<div className="card p-8 text-center">通知はありません</div>}
          render={(n) => (
            <Link
              to={notificationLink(n)}
              className={`card flex items-start gap-3 p-4 hover:bg-slate-50 ${n.read ? "" : "border-indigo-300 bg-indigo-50/50"}`}
            >
              <span aria-hidden="true" className="text-xl">
                {ICON[n.type]}
              </span>
              <span className="flex-1">
                <span className={`block ${n.read ? "" : "font-bold"}`}>
                  {!n.read && <span className="mr-2 rounded bg-indigo-600 px-1.5 py-0.5 text-xs font-bold text-white">未読</span>}
                  {notificationText(n)}
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {formatDistanceToNow(new Date(n.createdAt), { locale: ja, addSuffix: true })}
                </span>
              </span>
            </Link>
          )}
        />
      </div>
    </main>
  );
}
