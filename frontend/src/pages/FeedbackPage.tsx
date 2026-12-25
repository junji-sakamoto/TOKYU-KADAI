import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { api } from "../api";
import { useEvent } from "../api/queries";
import { ApiError, errorMessage } from "../api/types";
import { BackLink } from "../components/BackLink";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FormField } from "../components/FormField";
import { useLeaveGuard } from "../components/LeaveGuard";
import { QueryPending } from "../components/QueryPending";
import { useToast } from "../components/toast-context";
import { useGoBack } from "../lib/use-go-back";
import { formatRange } from "../lib/datetime";
import { feedbackSchema, type FeedbackValues } from "../schemas/communication";
import { countChars } from "../schemas/text";
import { NotFoundPage } from "./NotFoundPage";

/** S-19 アンケート(F-83。画面設計 16.5) */
export function FeedbackPage() {
  const { id = "" } = useParams();
  const event = useEvent(id);
  const navigate = useNavigate();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const toast = useToast();
  const form = useForm<FeedbackValues>({ resolver: zodResolver(feedbackSchema), defaultValues: { rating: "", comment: "" } });
  const [confirming, setConfirming] = useState<FeedbackValues | null>(null);
  const guard = useLeaveGuard(form.formState.isDirty);
  const comment = useWatch({ control: form.control, name: "comment" });

  if (event.error instanceof ApiError && event.error.code === "NOT_FOUND") return <NotFoundPage what="イベント" />;
  if (!event.data) return <QueryPending query={event} />;
  const e = event.data;

  return (
    <main>
      <title>{`アンケート：${e.title} | イベント予約管理`}</title>
      <BackLink />
      <h1 className="mt-2 text-2xl font-bold">アンケート</h1>
      <p className="mt-1 text-sm text-slate-600">
        『{e.title}』 {formatRange(e.startsAt, e.endsAt)}
      </p>
      {e.feedback !== "CAN_SEND" ? (
        <p role="alert" className="card mt-4 p-6 text-center">
          {e.feedback === "SENT" ? "このイベントのアンケートは送信済みです" : "このイベントのアンケートは送れません"}
        </p>
      ) : (
        <form onSubmit={(ev) => void form.handleSubmit((v) => setConfirming(v))(ev)} noValidate className="card mt-4 max-w-xl space-y-5 p-5">
          <fieldset aria-describedby={form.formState.errors.rating ? "rating-error" : undefined}>
            <legend className="text-sm font-medium">
              満足度<span className="ml-1 text-xs text-red-700">必須</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="flex cursor-pointer flex-col items-center rounded-md border border-slate-200 px-3 py-2 text-sm has-checked:border-indigo-600 has-checked:bg-indigo-50 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600">
                  <input type="radio" value={n} {...form.register("rating")} aria-label={`星 ${n}（5段階）`} className="sr-only" />
                  <span aria-hidden="true" className="text-xl text-amber-500">
                    {"★".repeat(n)}
                  </span>
                  <span aria-hidden="true">{n}</span>
                </label>
              ))}
            </div>
            {form.formState.errors.rating && (
              <p id="rating-error" role="alert" className="mt-1 text-sm text-red-700">
                {form.formState.errors.rating.message}
              </p>
            )}
          </fieldset>
          <FormField label="感想" hint={`残り ${500 - countChars(comment)} 文字`} error={form.formState.errors.comment?.message}>
            {(p) => <textarea {...p} {...form.register("comment")} rows={5} className="input" />}
          </FormField>
          <p className="text-xs text-slate-600">感想は主催者に名前なしで届きます。少ない人数のときは、内容から誰かわかることがあります。</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={goBack} className="btn-secondary">
              キャンセル
            </button>
            <button type="submit" className="btn-primary">
              送る
            </button>
          </div>
        </form>
      )}
      {confirming && (
        <ConfirmDialog
          title="アンケートの確認"
          confirmLabel="送る"
          onClose={() => setConfirming(null)}
          onConfirm={async () => {
            try {
              await api.feedback.send(id, feedbackSchema.parse(confirming));
              guard.done();
              toast("アンケートを送りました");
              await queryClient.invalidateQueries({ queryKey: ["events"] });
              navigate(`/events/${id}`, { replace: true });
            } catch (err) {
              toast(errorMessage(err, { useServerMessage: true }), "error");
              throw err;
            }
          }}
        >
          送ったあとは直せません。送りますか？
        </ConfirmDialog>
      )}
      {guard.dialog}
    </main>
  );
}
