import { zodResolver } from "@hookform/resolvers/zod";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router";
import { api } from "../api";
import { errorMessage, type EventItem, type Question } from "../api/types";
import { announceBlockedReason } from "../lib/announce";
import { formatShort } from "../lib/datetime";
import { answerSchema, type AnswerValues, questionSchema, type QuestionValues } from "../schemas/communication";
import { ComposeToggle } from "./ComposeToggle";
import { ConfirmDialog } from "./ConfirmDialog";
import { FormField } from "./FormField";
import { HINT, withReason } from "../lib/button-hints";
import { InfiniteList } from "./InfiniteList";
import { QueryPending } from "./QueryPending";
import { Tooltip } from "./Tooltip";
import { useToast } from "./toast-context";

/** 通知から #questions のように開いたとき、読み込めたらその欄まで動かす(画面設計 10章) */
function useScrollToHash(id: string, ready: boolean) {
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (ready && hash === `#${id}`) ref.current?.scrollIntoView({ block: "start" });
  }, [ready, hash, id]);
  return ref;
}

/** S-4 の「お知らせ」の欄(F-81)。申し込み中の人と主催者にだけ出す(画面設計 16.1) */
export function AnnouncementsSection({ event }: { event: EventItem }) {
  const visible = event.isOrganizer || event.isRegistered;
  const list = useQuery({
    // ["events"] とまとめて読み直さない。キャンセルした直後に、もう見られないお知らせを読みに行って断られるため。
    // 増えるのは、送ったとき(S-15)と、リアルタイムの通知が届いたとき(Layout)だけ
    queryKey: ["announcements", event.id],
    queryFn: () => api.announcements.list(event.id),
    enabled: visible,
  });
  const ref = useScrollToHash("announcements", Boolean(list.data));
  if (!visible) return null;

  const reason = announceBlockedReason(event);

  return (
    <section ref={ref} id="announcements" aria-labelledby="announcements-title" className="card mt-4 scroll-mt-20 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="announcements-title" className="text-lg font-bold">
          お知らせ
        </h2>
        {event.isOrganizer && (
          <div className="text-right">
            {reason ? (
              <>
                <Tooltip text={withReason(HINT.announce, reason)} align="end">
                  <button type="button" disabled aria-describedby="announce-reason" className="btn-secondary">
                    お知らせを送る
                  </button>
                </Tooltip>
                <p id="announce-reason" className="mt-1 text-xs text-slate-600">
                  {reason}
                </p>
              </>
            ) : (
              <Tooltip text={HINT.announce} align="end">
                <Link to={`/events/${event.id}/announcements/new`} className="btn-secondary">
                  お知らせを送る
                </Link>
              </Tooltip>
            )}
          </div>
        )}
      </div>
      {!list.data ? (
        <QueryPending query={list} />
      ) : list.data.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">まだお知らせはありません</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {list.data.map((a) => (
            <li key={a.id} className="rounded-md border border-amber-200 bg-amber-50/60 p-3">
              <p className="font-bold">{a.title}</p>
              <p className="text-xs text-slate-500">
                {formatShort(a.createdAt)}
                {event.isOrganizer && ` ・ 送った人数：${a.recipientCount}人`}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** S-4 の「質問」の欄(F-80。画面設計 16.1) */
export function QuestionsSection({ event }: { event: EventItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useInfiniteQuery({
    queryKey: ["events", "questions", event.id],
    queryFn: ({ pageParam }) => api.questions.list(event.id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const ref = useScrollToHash("questions", Boolean(list.data));
  const [deleting, setDeleting] = useState<Question | null>(null);
  const open = event.status === "PUBLISHED" && event.availability !== "ENDED";

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["events"] });

  const form = useForm<QuestionValues>({ resolver: zodResolver(questionSchema), defaultValues: { body: "" } });
  const ask = async (v: QuestionValues, close: () => void) => {
    try {
      await api.questions.ask(event.id, questionSchema.parse(v).body);
      close();
      toast("質問を送りました");
    } catch (e) {
      toast(errorMessage(e, { useServerMessage: true }), "error");
    } finally {
      await refresh();
    }
  };

  return (
    <section ref={ref} id="questions" aria-labelledby="questions-title" className="card mt-4 scroll-mt-20 p-5">
      <h2 id="questions-title" className="text-lg font-bold">
        質問（{event.questionCount}件）
      </h2>
      <div className="mt-3">
        <InfiniteList
          query={list}
          endText=""
          empty={<p className="text-sm text-slate-600">まだ質問はありません</p>}
          render={(q) => <QuestionItem question={q} event={event} open={open} onDelete={() => setDeleting(q)} onChanged={refresh} />}
        />
      </div>

      {!event.isOrganizer && open && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <ComposeToggle openLabel="主催者に質問する" dirty={form.formState.isDirty} onDiscard={() => form.reset()}>
            {({ cancelButton, close }) => (
              <form onSubmit={(e) => void form.handleSubmit((v) => ask(v, close))(e)} noValidate className="space-y-2">
                <FormField label="主催者に質問する" hint="質問と答えは、このイベントを見られる人全員に見えます（500文字まで）" error={form.formState.errors.body?.message}>
                  {(p) => <textarea {...p} {...form.register("body")} rows={3} className="input" />}
                </FormField>
                <div className="flex justify-end gap-2">
                  {cancelButton}
                  <button type="submit" disabled={form.formState.isSubmitting} className="btn-primary">
                    {form.formState.isSubmitting ? "送信中…" : "質問する"}
                  </button>
                </div>
              </form>
            )}
          </ComposeToggle>
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title="質問を消す"
          confirmLabel="消す"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api.questions.remove(deleting.id);
              toast("質問を消しました");
            } catch (e) {
              toast(errorMessage(e, { useServerMessage: true }), "error");
              throw e;
            } finally {
              await refresh();
            }
          }}
        >
          この質問を消しますか？
        </ConfirmDialog>
      )}
    </section>
  );
}

function QuestionItem({
  question: q,
  event,
  open,
  onDelete,
  onChanged,
}: {
  question: Question;
  event: EventItem;
  open: boolean;
  onDelete: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const toast = useToast();
  const current = q.answer ?? "";
  const form = useForm<AnswerValues>({ resolver: zodResolver(answerSchema), defaultValues: { answer: current } });
  // 保存したあと、新しい答えを入力欄にも映す。書きかけは消さない
  useEffect(() => form.reset({ answer: current }, { keepDirtyValues: true }), [form, current]);
  const save = async (v: AnswerValues, close: () => void) => {
    try {
      await api.questions.answer(q.id, answerSchema.parse(v).answer);
      close();
      toast("答えを保存しました");
    } catch (e) {
      toast(errorMessage(e, { useServerMessage: true }), "error");
    } finally {
      await onChanged();
    }
  };

  return (
    <div className="rounded-md border border-slate-200 p-3">
      <p className="text-xs text-slate-500">
        <Link to={`/users/${q.author.id}`} className="hover:underline">
          {q.author.displayName}
        </Link>{" "}
        ・ {formatShort(q.createdAt)}
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words">{q.body}</p>

      {q.answer ? (
        <div className="mt-2 rounded bg-indigo-50 p-2 text-sm">
          <span className="mr-2 rounded bg-indigo-600 px-1.5 py-0.5 text-xs font-bold text-white">主催者の答え</span>
          <span className="whitespace-pre-wrap break-words">{q.answer}</span>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-500">まだ答えはありません</p>
      )}

      <div className="mt-2 flex flex-wrap justify-end gap-2">
        {event.isOrganizer && open && (
          <ComposeToggle
            openLabel={q.answer ? "答えを直す" : "答える"}
            hint={HINT.answer}
            dirty={form.formState.isDirty}
            onDiscard={() => form.reset({ answer: current })}
          >
            {({ cancelButton, close }) => (
              <form onSubmit={(e) => void form.handleSubmit((v) => save(v, close))(e)} noValidate className="space-y-2">
                <FormField label="答え" hint="1000文字まで" error={form.formState.errors.answer?.message}>
                  {(p) => <textarea {...p} {...form.register("answer")} rows={3} className="input" />}
                </FormField>
                <div className="flex justify-end gap-2">
                  {cancelButton}
                  <button type="submit" disabled={form.formState.isSubmitting} className="btn-primary">
                    {form.formState.isSubmitting ? "送信中…" : "保存する"}
                  </button>
                </div>
              </form>
            )}
          </ComposeToggle>
        )}
        {q.canDelete && (
          <Tooltip text={HINT.deleteQuestion} align="end">
            <button type="button" onClick={onDelete} className="btn-secondary py-1 text-sm text-red-700">
              消す
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
