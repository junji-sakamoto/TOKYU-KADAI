import { Link, useSearchParams } from "react-router";
import { useMyRegistrations } from "../api/queries";
import { EventCard } from "../components/EventCard";
import { InfiniteList } from "../components/InfiniteList";
import { Tabs } from "../components/Tabs";
import { Tooltip } from "../components/Tooltip";
import { HINT } from "../lib/button-hints";

/** S-6 自分の参加予定(F-34)。過去のイベントには、アンケートのボタンを出す(F-83) */
export function MyRegistrationsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "past" ? "past" : "upcoming";
  const list = useMyRegistrations(tab);
  return (
    <main>
      <title>参加予定 | イベント予約管理</title>
      <h1 className="text-2xl font-bold">自分の参加予定</h1>
      <div className="mt-4">
        <Tabs
          label="参加予定の時期"
          value={tab}
          onChange={(v) => setParams(v === "past" ? { tab: "past" } : {})}
          tabs={[
            { value: "upcoming", label: "これから" },
            { value: "past", label: "過去" },
          ]}
        />
      </div>
      <div className="mt-4">
        <InfiniteList
          query={list}
          render={(e) => (
            <EventCard
              event={e}
              actions={
                e.feedback === "CAN_SEND" ? (
                  <Tooltip text={HINT.feedback}>
                    <Link to={`/events/${e.id}/feedback`} className="btn-secondary py-1 text-sm">
                      アンケートに答える
                    </Link>
                  </Tooltip>
                ) : e.feedback === "SENT" ? (
                  <span className="text-xs text-emerald-700">✓ アンケート送信済み</span>
                ) : undefined
              }
            />
          )}
          endText=""
          empty={
            <div className="card p-8 text-center">
              <p>申し込んだイベントはありません</p>
              <Link to="/" className="btn-primary mt-3">
                イベントを探す
              </Link>
            </div>
          }
        />
      </div>
    </main>
  );
}
