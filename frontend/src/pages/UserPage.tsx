import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { ApiError } from "../api/types";
import { useMe } from "../auth/use-me";
import { BackLink } from "../components/BackLink";
import { EventCard } from "../components/EventCard";
import { InfiniteList } from "../components/InfiniteList";
import { QueryPending } from "../components/QueryPending";
import { NotFoundPage } from "./NotFoundPage";

/** S-11 プロフィール(F-05)。メールアドレスは出さない */
export function UserPage() {
  const { id = "" } = useParams();
  const me = useMe().data;
  const user = useQuery({ queryKey: ["users", id], queryFn: () => api.users.get(id) });
  const events = useInfiniteQuery({
    queryKey: ["users", id, "events"],
    queryFn: ({ pageParam }) => api.users.events(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  if (user.error instanceof ApiError && user.error.code === "NOT_FOUND") return <NotFoundPage what="ユーザー" />;
  if (!user.data) return <QueryPending query={user} />;
  const isMe = me?.id === id;

  return (
    <main>
      <title>{`${user.data.displayName} | イベント予約管理`}</title>
      <BackLink />
      <section className="card mt-2 flex items-start gap-4 p-5">
        <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xl font-bold text-indigo-800">
          {user.data.displayName.slice(0, 1)}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-bold">{user.data.displayName}</h1>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{user.data.bio ?? "自己紹介はまだありません"}</p>
        </div>
        {isMe && (
          <Link to="/settings/profile" className="btn-secondary">
            編集
          </Link>
        )}
      </section>
      <h2 className="mt-6 font-bold">主催する、これから開催のイベント</h2>
      <div className="mt-3">
        <InfiniteList query={events} endText="" render={(e) => <EventCard event={e} />} empty={<p className="card p-6 text-center text-sm">これから開催のイベントはありません</p>} />
      </div>
    </main>
  );
}
