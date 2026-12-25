import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useParams } from "react-router";
import { api } from "../api";
import { ApiError, errorMessage, type InquiryDetail, type InquiryStatus } from "../api/types";
import { useMe } from "../auth/use-me";
import { BackLink } from "../components/BackLink";
import { ComposeToggle } from "../components/ComposeToggle";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FormField } from "../components/FormField";
import { InquiryStatusBadge } from "../components/InquiryBadges";
import { QueryPending } from "../components/QueryPending";
import { Tooltip } from "../components/Tooltip";
import { HINT } from "../lib/button-hints";
import { useToast } from "../components/toast-context";
import { formatShort } from "../lib/datetime";
import { INQUIRY_CATEGORY_LABEL, INQUIRY_STATUS_LABEL, replySchema, type ReplyValues } from "../schemas/communication";
import { countChars } from "../schemas/text";
import { NotFoundPage } from "./NotFoundPage";

/** S-17 問い合わせの詳細(F-82。画面設計 16.3)。本人と運営者だけが見られる */
export function InquiryDetailPage() {
  const { id = "" } = useParams();
  const query = useQuery({ queryKey: ["inquiries", "detail", id], queryFn: () => api.inquiries.get(id) });
  if (query.error instanceof ApiError && query.error.code === "NOT_FOUND") return <NotFoundPage what="問い合わせ" />;
  if (!query.data) return <QueryPending query={query} />;
  return <InquiryView inquiry={query.data} />;
}

function InquiryView({ inquiry: i }: { inquiry: InquiryDetail }) {
  const me = useMe().data!;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [closing, setClosing] = useState(false);
  const form = useForm<ReplyValues>({ resolver: zodResolver(replySchema), defaultValues: { body: "" } });
  const body = useWatch({ control: form.control, name: "body" });
  const operatorView = me.isOperator && i.author.id !== me.id;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["inquiries"] });
    void queryClient.invalidateQueries({ queryKey: ["operator"] });
  };

  const reply = async (v: ReplyValues, close: () => void) => {
    try {
      await api.inquiries.reply(i.id, replySchema.parse(v).body);
      close();
      toast("返信しました");
    } catch (e) {
      toast(errorMessage(e, { useServerMessage: true }), "error");
    } finally {
      await refresh();
    }
  };

  const setStatus = async (status: InquiryStatus) => {
    try {
      await api.operator.setStatus(i.id, status);
      toast(`「${INQUIRY_STATUS_LABEL[status]}」にしました`);
    } catch (e) {
      toast(errorMessage(e, { useServerMessage: true }), "error");
      throw e;
    } finally {
      await refresh();
    }
  };

  return (
    <main>
      <title>{`問い合わせ：${i.subject} | イベント予約管理`}</title>
      <BackLink />
      <article className="card mt-2 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <InquiryStatusBadge status={i.status} />
          <span className="text-sm text-slate-600">{INQUIRY_CATEGORY_LABEL[i.category]}</span>
        </div>
        <h1 className="mt-2 text-xl font-bold">{i.subject}</h1>
        <p className="text-xs text-slate-500">
          {i.author.displayName} ・ {formatShort(i.createdAt)}
        </p>
        <p className="mt-3 whitespace-pre-wrap break-words">{i.body}</p>

        {operatorView && (
          <label className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm">
            <span className="font-medium">状態（運営者だけ）</span>
            <Tooltip text={HINT.inquiryStatus}>
              <select
                value={i.status}
                onChange={(e) => {
                  const v = e.target.value as InquiryStatus;
                  if (v === "CLOSED") setClosing(true);
                  else void setStatus(v).catch(() => undefined);
                }}
                className="input w-auto py-1"
              >
                {Object.entries(INQUIRY_STATUS_LABEL).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </Tooltip>
          </label>
        )}
      </article>

      <section aria-labelledby="replies" className="mt-4">
        <h2 id="replies" className="text-lg font-bold">
          やり取り（{i.replies.length}件）
        </h2>
        {i.replies.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">まだ返信はありません</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {i.replies.map((r) => (
              <li key={r.id} className={`card p-4 ${r.fromOperator ? "border-indigo-200 bg-indigo-50/50" : ""}`}>
                <p className="text-xs text-slate-500">
                  {r.fromOperator ? <span className="rounded bg-indigo-600 px-1.5 py-0.5 font-bold text-white">運営</span> : r.author?.displayName} ・{" "}
                  {formatShort(r.createdAt)}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.body}</p>
              </li>
            ))}
          </ul>
        )}

        {i.status === "CLOSED" ? (
          <p className="card mt-4 p-4 text-sm">この問い合わせは完了しています。続きは新しい問い合わせで送ってください。</p>
        ) : (
          <div className="mt-4">
            <ComposeToggle openLabel={operatorView ? "運営として返信する" : "返信する"} dirty={form.formState.isDirty} onDiscard={() => form.reset()}>
              {({ cancelButton, close }) => (
                <form onSubmit={(e) => void form.handleSubmit((v) => reply(v, close))(e)} noValidate className="card space-y-3 p-4">
                  <FormField label={operatorView ? "運営として返信する" : "返信する"} hint={`残り ${2000 - countChars(body)} 文字`} error={form.formState.errors.body?.message}>
                    {(p) => <textarea {...p} {...form.register("body")} rows={4} className="input" />}
                  </FormField>
                  <div className="flex justify-end gap-2">
                    {cancelButton}
                    <button type="submit" disabled={form.formState.isSubmitting} className="btn-primary">
                      {form.formState.isSubmitting ? "送信中…" : "返信する"}
                    </button>
                  </div>
                </form>
              )}
            </ComposeToggle>
          </div>
        )}
      </section>

      {closing && (
        <ConfirmDialog title="完了の確認" confirmLabel="完了にする" onClose={() => setClosing(false)} onConfirm={() => setStatus("CLOSED")}>
          完了にすると、どちらも返信できなくなります。
        </ConfirmDialog>
      )}
    </main>
  );
}
