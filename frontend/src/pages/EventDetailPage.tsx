import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../api";
import { useEvent } from "../api/queries";
import { ApiError, errorMessage, type EventItem } from "../api/types";
import { BackLink } from "../components/BackLink";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { AnnouncementsSection, QuestionsSection } from "../components/EventCommunication";
import { AvailabilityBadge } from "../components/EventCard";
import { Tooltip } from "../components/Tooltip";
import { HINT, withReason } from "../lib/button-hints";
import { QueryPending } from "../components/QueryPending";
import { useToast } from "../components/toast-context";
import { UNAVAILABLE_REASON } from "../lib/availability";
import { formatDateTime, formatRange } from "../lib/datetime";
import { NotFoundPage } from "./NotFoundPage";

type Dialog = "register" | "cancelRegistration" | "publish" | "cancelEvent" | "delete" | null;

/** S-4 イベントの詳細(F-12〜F-15、F-18、F-30、F-31、F-35。お知らせと質問の欄は F-80、F-81) */
export function EventDetailPage() {
  const { id = "" } = useParams();
  const query = useEvent(id);
  if (query.error instanceof ApiError && query.error.code === "NOT_FOUND") return <NotFoundPage what="イベント" />;
  if (!query.data) return <QueryPending query={query} />;
  return <EventDetail event={query.data} />;
}

function EventDetail({ event }: { event: EventItem }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  /**
   * 操作のあとは、成功しても失敗しても、イベントを読み直して席の数とボタンを今の状態に合わせる。
   * useServerMessage：主催者の操作(公開、中止)と、キャンセル(場面で文言が違う DEADLINE_PASSED)は、断られた理由をサーバーの文言で出す。
   * closeOnRefusal：申し込みとキャンセルは、サーバーに断られたら(満席など)ダイアログを閉じ、読み直した状態を見せる。
   * 開いたままだと、押しても同じ理由で断られる「申し込む」が残るため。つながらないときは開いたままにし、もう一度押せる(画面設計 13章)
   */
  const run = async (
    action: () => Promise<unknown>,
    done: string,
    { useServerMessage = false, closeOnRefusal = false } = {},
  ) => {
    try {
      await action();
      toast(done);
    } catch (e) {
      toast(errorMessage(e, { useServerMessage }), "error");
      if (!(closeOnRefusal && e instanceof ApiError && e.status >= 400 && e.status < 500)) throw e;
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer"] });
    }
  };

  const started = event.availability === "ONGOING" || event.availability === "ENDED";
  const reason = UNAVAILABLE_REASON[event.availability];

  return (
    <main>
      <title>{`${event.title} | イベント予約管理`}</title>
      <BackLink />
      <article className="card mt-2 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <AvailabilityBadge value={event.availability} status={event.status} />
          <span className="text-slate-600">{event.category.name}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold">{event.title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          主催：
          <Link to={`/users/${event.organizer.id}`} className="text-indigo-700 hover:underline">
            {event.organizer.displayName}
          </Link>
        </p>

        <dl className="mt-5 grid grid-cols-[5rem_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-slate-500">日時</dt>
          <dd>{formatRange(event.startsAt, event.endsAt)}</dd>
          {event.deadlineAt !== event.startsAt && (
            <>
              <dt className="text-slate-500">締切</dt>
              <dd>{formatDateTime(event.deadlineAt)}</dd>
            </>
          )}
          <dt className="text-slate-500">形式</dt>
          <dd>
            {event.format === "VENUE" ? (
              <>会場：{event.venue}</>
            ) : event.onlineUrl ? (
              <>
                オンライン：
                <a href={event.onlineUrl} target="_blank" rel="noreferrer noopener" className="break-all text-indigo-700 underline">
                  {event.onlineUrl}
                </a>
              </>
            ) : (
              <>オンライン（参加用の URL は、申し込むと表示されます）</>
            )}
          </dd>
          <dt className="text-slate-500">定員</dt>
          <dd>
            {event.capacity}人（残り {Math.max(0, event.remainingSeats)}席）
          </dd>
          {event.tags.length > 0 && (
            <>
              <dt className="text-slate-500">タグ</dt>
              <dd className="flex flex-wrap gap-2">
                {event.tags.map((t) => (
                  <Link key={t} to={`/?tag=${encodeURIComponent(t)}`} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800 hover:bg-indigo-100">
                    #{t}
                  </Link>
                ))}
              </dd>
            </>
          )}
        </dl>

        {/* 説明は文字のまま出す。HTML として動かさない(機能定義書 02 4.3) */}
        <p className="mt-5 whitespace-pre-wrap break-words border-t border-slate-100 pt-5 leading-relaxed">{event.description}</p>

        <div className="mt-6 border-t border-slate-100 pt-5">
          {event.isOrganizer ? (
            <OrganizerActions event={event} started={started} onOpen={setDialog} />
          ) : event.isRegistered && !started && event.status !== "CANCELED" ? (
            <div>
              <p className="mb-3 text-sm font-medium text-emerald-700">✓ 申し込み済みです</p>
              <Tooltip text={HINT.cancelRegistration}>
                <button type="button" onClick={() => setDialog("cancelRegistration")} className="btn-secondary">
                  キャンセルする
                </button>
              </Tooltip>
            </div>
          ) : event.isRegistered && event.status === "CANCELED" ? (
            <p className="text-sm font-medium">申し込んでいましたが、このイベントは中止になりました。</p>
          ) : event.feedback === "CAN_SEND" ? (
            <div>
              <p className="mb-3 text-sm">参加ありがとうございました。感想を主催者に送れます（終了から30日まで）。</p>
              <Tooltip text={HINT.feedback}>
                <Link to={`/events/${event.id}/feedback`} className="btn-primary">
                  アンケートに答える
                </Link>
              </Tooltip>
            </div>
          ) : event.feedback === "SENT" ? (
            <p className="text-sm font-medium text-emerald-700">✓ アンケートは送信済みです</p>
          ) : (
            <div>
              <Tooltip text={withReason(HINT.register, reason)} className="w-full sm:w-auto">
                <button
                  type="button"
                  disabled={Boolean(reason)}
                  aria-describedby={reason ? "register-reason" : undefined}
                  onClick={() => setDialog("register")}
                  className="btn-primary w-full px-8 sm:w-auto"
                >
                  申し込む
                </button>
              </Tooltip>
              {reason && (
                <p id="register-reason" className="mt-2 text-sm text-slate-600">
                  {reason}
                </p>
              )}
            </div>
          )}
        </div>
      </article>

      <AnnouncementsSection event={event} />
      <QuestionsSection event={event} />

      {dialog === "register" && (
        <ConfirmDialog
          title="申し込みの確認"
          confirmLabel="申し込む"
          onClose={() => setDialog(null)}
          onConfirm={() => run(() => api.registrations.register(event.id), "参加が確定しました", { closeOnRefusal: true })}
        >
          <p>『{event.title}』に申し込みますか？</p>
          <p className="mt-1 text-slate-500">{formatRange(event.startsAt, event.endsAt)}</p>
        </ConfirmDialog>
      )}
      {dialog === "cancelRegistration" && (
        <ConfirmDialog
          title="キャンセルの確認"
          confirmLabel="キャンセルする"
          onClose={() => setDialog(null)}
          onConfirm={() => run(() => api.registrations.cancel(event.id), "キャンセルしました", { useServerMessage: true, closeOnRefusal: true })}
        >
          申し込みをキャンセルしますか？ 満席になると、もう一度申し込めないことがあります。
        </ConfirmDialog>
      )}
      {dialog === "publish" && (
        <ConfirmDialog title="公開の確認" confirmLabel="公開する" onClose={() => setDialog(null)} onConfirm={() => run(() => api.events.publish(event.id), "公開しました", { useServerMessage: true })}>
          公開すると、ほかの人が見て申し込めるようになります。下書きには戻せません。
        </ConfirmDialog>
      )}
      {dialog === "cancelEvent" && (
        <ConfirmDialog title="中止の確認" confirmLabel="中止する" danger onClose={() => setDialog(null)} onConfirm={() => run(() => api.events.cancel(event.id), "中止しました", { useServerMessage: true })}>
          中止すると元に戻せません。参加者（{event.registeredCount}人）に知らせます。
        </ConfirmDialog>
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          title="削除の確認"
          confirmLabel="削除する"
          danger
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            try {
              await api.events.remove(event.id);
            } catch (e) {
              toast(errorMessage(e), "error");
              throw e;
            }
            // 消したイベントを読み直さないよう、先に画面を移る
            navigate("/me/events", { replace: true });
            toast("削除しました");
            queryClient.removeQueries({ queryKey: ["events", "detail", event.id] });
            void queryClient.invalidateQueries({ queryKey: ["events"] });
            void queryClient.invalidateQueries({ queryKey: ["organizer"] });
          }}
        >
          削除すると元に戻せません。
        </ConfirmDialog>
      )}
    </main>
  );
}

function OrganizerActions({ event, started, onOpen }: { event: EventItem; started: boolean; onOpen: (d: Dialog) => void }) {
  const hasRegistrations = event.registeredCount > 0;
  if (event.status === "DRAFT") {
    return (
      <div className="flex flex-wrap gap-2">
        <Tooltip text={HINT.publish}>
          <button type="button" onClick={() => onOpen("publish")} className="btn-primary">
            公開する
          </button>
        </Tooltip>
        <Tooltip text={HINT.editEvent}>
          <Link to={`/events/${event.id}/edit`} className="btn-secondary">
            直す
          </Link>
        </Tooltip>
        <Tooltip text={HINT.deleteEvent}>
          <button type="button" onClick={() => onOpen("delete")} className="btn-secondary text-red-700">
            削除
          </button>
        </Tooltip>
      </div>
    );
  }
  const stats = (
    <Tooltip text={HINT.stats}>
      <Link to={`/me/events/${event.id}`} className="btn-secondary">
        参加者と数字
      </Link>
    </Tooltip>
  );
  if (started || event.status === "CANCELED") return <div className="flex flex-wrap gap-2">{stats}</div>;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Tooltip text={HINT.editEvent}>
          <Link to={`/events/${event.id}/edit`} className="btn-primary">
            直す
          </Link>
        </Tooltip>
        {stats}
        <Tooltip text={HINT.cancelEvent}>
          <button type="button" onClick={() => onOpen("cancelEvent")} className="btn-secondary text-red-700">
            中止する
          </button>
        </Tooltip>
        <Tooltip text={withReason(HINT.deleteEvent, hasRegistrations ? "申し込みがあるので削除できません。中止にしてください" : null)}>
          <button
            type="button"
            disabled={hasRegistrations}
            aria-describedby={hasRegistrations ? "delete-reason" : undefined}
            onClick={() => onOpen("delete")}
            className="btn-secondary text-red-700"
          >
            削除
          </button>
        </Tooltip>
      </div>
      {hasRegistrations && (
        <p id="delete-reason" className="mt-2 text-sm text-slate-600">
          申し込みがあるので削除できません。中止にしてください
        </p>
      )}
    </div>
  );
}
