import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api";
import { ApiError, type InquiryStatus } from "../api/types";
import { useMe } from "../auth/use-me";
import { InfiniteList } from "../components/InfiniteList";
import { InquiryStatusBadge } from "../components/InquiryBadges";
import { Tabs } from "../components/Tabs";
import { formatShort } from "../lib/datetime";
import { INQUIRY_CATEGORY_LABEL, INQUIRY_STATUS_LABEL } from "../schemas/communication";
import { NotFoundPage } from "./NotFoundPage";

const STATUSES: InquiryStatus[] = ["OPEN", "IN_PROGRESS", "CLOSED"];

/** S-18 運営者の問い合わせの一覧(F-82。画面設計 16.4)。運営者でない人には「見つかりません」 */
export function OperatorInquiriesPage() {
  const me = useMe().data!;
  const [params, setParams] = useSearchParams();
  const raw = params.get("status");
  const status: InquiryStatus = STATUSES.includes(raw as InquiryStatus) ? (raw as InquiryStatus) : "OPEN";
  const list = useInfiniteQuery({
    queryKey: ["operator", "inquiries", status],
    queryFn: ({ pageParam }) => api.operator.inquiries(status, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: me.isOperator,
  });

  // 運営者の画面があることも見せない(画面設計 16.4)
  if (!me.isOperator || (list.error instanceof ApiError && list.error.code === "FORBIDDEN")) return <NotFoundPage />;
  const counts = list.data?.pages[0]?.counts;

  return (
    <main>
      <title>運営：問い合わせ | イベント予約管理</title>
      <h1 className="text-2xl font-bold">問い合わせの一覧（運営）</h1>
      <p className="mt-1 text-sm text-slate-600">古い順（待たせている順）に出します。</p>
      <div className="mt-4">
        <Tabs
          label="問い合わせの状態"
          value={status}
          onChange={(v) => setParams(v === "OPEN" ? {} : { status: v })}
          tabs={STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABEL[s], count: counts?.[s] }))}
        />
      </div>
      <div className="mt-4">
        <InfiniteList
          query={list}
          endText=""
          empty={<div className="card p-6 text-center text-sm">問い合わせはありません</div>}
          render={(i) => (
            <Link to={`/inquiries/${i.id}`} className="card block p-4 hover:bg-slate-50">
              <span className="flex flex-wrap items-center gap-2">
                <InquiryStatusBadge status={i.status} />
                <span className="text-xs text-slate-500">{INQUIRY_CATEGORY_LABEL[i.category]}</span>
              </span>
              <span className="mt-1 block font-bold">{i.subject}</span>
              <span className="mt-1 block text-xs text-slate-500">
                {i.author.displayName} ・ 送った日時 {formatShort(i.createdAt)}
                {i.lastReplyAt && ` ・ 最後の返信 ${formatShort(i.lastReplyAt)}`}
              </span>
            </Link>
          )}
        />
      </div>
    </main>
  );
}
