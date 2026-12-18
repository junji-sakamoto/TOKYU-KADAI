import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import type { MyEventsTab } from "../api/types";
import { EventCard } from "../components/EventCard";
import { InfiniteList } from "../components/InfiniteList";
import { Tabs } from "../components/Tabs";
import { Tooltip } from "../components/Tooltip";
import { HINT } from "../lib/button-hints";

const TABS: { value: MyEventsTab; label: string }[] = [
  { value: "draft", label: "下書き" },
  { value: "published", label: "公開中" },
  { value: "canceled", label: "中止" },
  { value: "ended", label: "終了" },
];

/** S-7 主催するイベント(F-40) */
export function MyEventsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: MyEventsTab = TABS.some((t) => t.value === raw) ? (raw as MyEventsTab) : "published";
  const list = useInfiniteQuery({
    queryKey: ["organizer", "events", tab],
    queryFn: ({ pageParam }) => api.organizer.events(tab, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const counts = list.data?.pages[0]?.counts;

  return (
    <main>
      <title>主催するイベント | イベント予約管理</title>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">主催するイベント</h1>
        <Tooltip text={HINT.createEvent}>
          <Link to="/events/new" className="btn-primary">
            ＋ イベントを作る
          </Link>
        </Tooltip>
      </div>
      <div className="mt-4">
        <Tabs
          label="イベントの状態"
          value={tab}
          onChange={(v) => setParams(v === "published" ? {} : { tab: v })}
          tabs={TABS.map((t) => ({ ...t, count: counts?.[t.value] }))}
        />
      </div>
      <div className="mt-4">
        <InfiniteList
          query={list}
          endText=""
          render={(e) => (
            <EventCard
              event={e}
              actions={
                <>
                  {e.status !== "DRAFT" && (
                    <Tooltip text={HINT.stats}>
                      <Link to={`/me/events/${e.id}`} className="btn-secondary py-1.5">
                        参加者と数字
                      </Link>
                    </Tooltip>
                  )}
                  {(e.status === "DRAFT" || e.availability !== "ENDED") && e.status !== "CANCELED" && e.availability !== "ONGOING" && (
                    <Tooltip text={HINT.editEvent}>
                      <Link to={`/events/${e.id}/edit`} className="btn-secondary py-1.5">
                        直す
                      </Link>
                    </Tooltip>
                  )}
                </>
              }
            />
          )}
          empty={<div className="card p-8 text-center">このタブのイベントはありません</div>}
        />
      </div>
    </main>
  );
}
