import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import { useEvent } from "../api/queries";
import { ApiError, errorMessage, type Participant } from "../api/types";
import { BackLink } from "../components/BackLink";
import { InfiniteList } from "../components/InfiniteList";
import { QueryPending } from "../components/QueryPending";
import { Tooltip as ButtonTip } from "../components/Tooltip";
import { HINT } from "../lib/button-hints";
import { useToast } from "../components/toast-context";
import { formatRange, formatShort } from "../lib/datetime";
import { NotFoundPage } from "./NotFoundPage";

/** S-8 参加者と数字(F-41〜F-43)。終わったイベントにはアンケートの欄(F-83)。主催者だけが見られる */
export default function EventStatsPage() {
  const { id = "" } = useParams();
  const event = useEvent(id);
  const participants = useQuery({ queryKey: ["organizer", "participants", id], queryFn: () => api.organizer.participants(id) });
  const stats = useQuery({ queryKey: ["organizer", "stats", id], queryFn: () => api.organizer.stats(id) });
  const toast = useToast();

  const error = event.error ?? participants.error ?? stats.error;
  if (error instanceof ApiError && error.code === "NOT_FOUND") return <NotFoundPage what="イベント" />;
  if (error instanceof ApiError && error.code === "FORBIDDEN") {
    return (
      <main>
        <BackLink />
        <p role="alert" className="card mt-4 p-8 text-center">{errorMessage(error)}</p>
      </main>
    );
  }
  if (!event.data || !participants.data || !stats.data) return <QueryPending query={event.data ? (participants.data ? stats : participants) : event} />;

  const e = event.data;
  const s = stats.data;
  const p = participants.data;

  const downloadCsv = async () => {
    try {
      // 受け取ったファイルを作り直さずにダウンロードさせる(先頭の BOM を残す。Excel の文字化けを防ぐ)
      const url = URL.createObjectURL(await api.organizer.csv(id));
      const a = document.createElement("a");
      a.href = url;
      a.download = `participants-${id}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(`CSV を書き出せませんでした。もう一度お試しください（${errorMessage(err)}）`, "error");
    }
  };

  return (
    <main>
      <title>{`参加者と数字：${e.title} | イベント予約管理`}</title>
      <BackLink />
      <h1 className="mt-2 text-2xl font-bold">
        <Link to={`/events/${e.id}`} className="hover:underline">
          {e.title}
        </Link>
      </h1>
      <p className="text-sm text-slate-600">{formatRange(e.startsAt, e.endsAt)}</p>

      <section aria-labelledby="numbers" className="mt-4 grid grid-cols-3 gap-3">
        <h2 id="numbers" className="sr-only">
          数字
        </h2>
        {[
          { label: "申込", value: `${s.registeredCount}人` },
          { label: "キャンセル", value: `${s.canceledCount}人` },
          { label: "席の埋まり", value: `${s.fillRate}%` },
        ].map((x) => (
          <div key={x.label} className="card p-4 text-center">
            <p className="text-xs text-slate-500">{x.label}</p>
            <p className="mt-1 text-2xl font-bold">{x.value}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="chart" className="card mt-4 p-4">
        <h2 id="chart" className="font-bold">
          日ごとの申込数
        </h2>
        <div className="mt-3 h-56" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            {/* 読み上げとキーボードでは表を使うので、グラフは Tab で止まらないようにする(accessibilityLayer。止まると、読み上げでは何もない所に止まる) */}
            <BarChart
              data={s.daily.map((d) => ({ ...d, label: d.date.slice(5).replace("-", "/") }))}
              accessibilityLayer={false}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} width={32} />
              <Tooltip formatter={(v) => [`${v}件`, "申込"]} />
              <Bar dataKey="count" fill="#4f46e5" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {/* グラフを読めない人のため、同じ値を表でも出す(画面設計 9章) */}
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-slate-600">表で見る</summary>
          <table className="mt-2 w-full max-w-xs text-left">
            <thead>
              <tr>
                <th className="py-1 font-medium">日付</th>
                <th className="py-1 text-right font-medium">申込数</th>
              </tr>
            </thead>
            <tbody>
              {s.daily.map((d) => (
                <tr key={d.date} className="border-t border-slate-100">
                  <td className="py-1">{d.date}</td>
                  <td className="py-1 text-right">{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <section aria-labelledby="participants" className="card mt-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="participants" className="font-bold">
            参加者（{p.registered.length}人）
          </h2>
          <ButtonTip text={HINT.csv} align="end">
            <button type="button" onClick={downloadCsv} className="btn-secondary">
              CSV で書き出す
            </button>
          </ButtonTip>
        </div>
        {p.registered.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">まだ申し込みはありません</p>
        ) : (
          <ParticipantTable rows={p.registered} kind="registered" />
        )}
        {p.canceled.length > 0 && (
          <>
            <h3 className="mt-6 font-bold">キャンセルした人（{p.canceled.length}人）</h3>
            <ParticipantTable rows={p.canceled} kind="canceled" />
          </>
        )}
      </section>

      {e.availability === "ENDED" && <FeedbackSection eventId={id} />}
    </main>
  );
}

/** アンケートの欄(画面設計 16.5)。終わったイベントだけで読む。誰が書いたかは出さない */
function FeedbackSection({ eventId }: { eventId: string }) {
  const query = useInfiniteQuery({
    queryKey: ["organizer", "feedback", eventId],
    queryFn: ({ pageParam }) => api.feedback.summary(eventId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  // 件数、平均、星ごとの数は、どのページにも同じものが入る
  const f = query.data?.pages[0];
  const bars = (["5", "4", "3", "2", "1"] as const).map((k) => ({ star: k, count: f?.distribution[k] ?? 0 }));
  return (
    <section aria-labelledby="feedback" className="card mt-4 p-4">
      <h2 id="feedback" className="font-bold">
        アンケート
      </h2>
      {!f ? (
        <QueryPending query={query} />
      ) : f.count === 0 ? (
        <p className="mt-3 text-sm text-slate-600">まだアンケートの回答はありません</p>
      ) : (
        <>
          <p className="mt-2 text-2xl font-bold">
            <span aria-hidden="true" className="text-amber-500">★ </span>
            {f.average?.toFixed(1)}
            <span className="ml-2 text-sm font-normal text-slate-600">（{f.count}件）</span>
          </p>
          <div className="mt-3 h-40" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} layout="vertical" accessibilityLayer={false}>
                <XAxis type="number" allowDecimals={false} fontSize={12} />
                <YAxis type="category" dataKey="star" fontSize={12} width={32} tickFormatter={(v) => `★${v}`} />
                <Tooltip formatter={(v) => [`${v}件`, "回答"]} />
                <Bar dataKey="count" fill="#f59e0b" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-slate-600">表で見る</summary>
            <table className="mt-2 w-full max-w-xs text-left">
              <thead>
                <tr>
                  <th className="py-1 font-medium">星</th>
                  <th className="py-1 text-right font-medium">件数</th>
                </tr>
              </thead>
              <tbody>
                {bars.map((b) => (
                  <tr key={b.star} className="border-t border-slate-100">
                    <td className="py-1">{b.star}</td>
                    <td className="py-1 text-right">{b.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <h3 className="mt-4 font-bold">感想</h3>
          <div className="mt-2">
            <InfiniteList
              query={query}
              endText=""
              empty={<p className="text-sm text-slate-600">感想はまだありません</p>}
              render={(c) => (
                <div className="rounded border border-slate-200 p-2 text-sm">
                  <span className="sr-only">星 {c.rating}</span>
                  <span aria-hidden="true" className="text-amber-600">
                    {"★".repeat(c.rating)}
                  </span>
                  <span className="ml-2 text-xs text-slate-500">{formatShort(c.createdAt)}</span>
                  <p className="mt-1 whitespace-pre-wrap break-words">{c.comment}</p>
                </div>
              )}
            />
          </div>
        </>
      )}
    </section>
  );
}

function ParticipantTable({ rows, kind }: { rows: Participant[]; kind: "registered" | "canceled" }) {
  return (
    <table className="mt-3 w-full text-left text-sm">
      <thead className="text-slate-500">
        <tr>
          <th className="py-1 font-medium">表示名</th>
          <th className="py-1 font-medium">{kind === "registered" ? "申し込んだ日時" : "キャンセルした日時"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.user.id} className="border-t border-slate-100">
            <td className="py-1.5">
              <Link to={`/users/${r.user.id}`} className="hover:underline">
                {r.user.displayName}
              </Link>
            </td>
            <td className="py-1.5 tabular-nums">{formatShort(kind === "registered" ? r.registeredAt : r.canceledAt!)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
