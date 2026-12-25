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
import { announceBlockedReason } from "../lib/announce";
import { useGoBack } from "../lib/use-go-back";
import { announcementSchema, type AnnouncementValues } from "../schemas/communication";
import { countChars } from "../schemas/text";
import { NotFoundPage } from "./NotFoundPage";

/** S-15 お知らせを送る(F-81。画面設計 16.2)。主催者だけ */
export function AnnouncementFormPage() {
  const { id = "" } = useParams();
  const event = useEvent(id);
  const navigate = useNavigate();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const toast = useToast();
  const form = useForm<AnnouncementValues>({ resolver: zodResolver(announcementSchema), defaultValues: { title: "", body: "" } });
  const [confirming, setConfirming] = useState<AnnouncementValues | null>(null);
  const guard = useLeaveGuard(form.formState.isDirty);
  const body = useWatch({ control: form.control, name: "body" });

  if (event.error instanceof ApiError && event.error.code === "NOT_FOUND") return <NotFoundPage what="イベント" />;
  if (!event.data) return <QueryPending query={event} />;
  const e = event.data;
  if (!e.isOrganizer) return <NotFoundPage what="イベント" />;
  const reason = announceBlockedReason(e);

  return (
    <main>
      <title>{`お知らせを送る：${e.title} | イベント予約管理`}</title>
      <BackLink />
      <h1 className="mt-2 text-2xl font-bold">お知らせを送る</h1>
      <p className="mt-1 text-sm text-slate-600">『{e.title}』</p>
      <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm">
        申し込み中の <strong>{e.registeredCount}人</strong> に、アプリの通知とメールで送ります。送ったあとは直せません。
      </p>
      <form onSubmit={(ev) => void form.handleSubmit((v) => setConfirming(v))(ev)} noValidate className="card mt-4 max-w-xl space-y-5 p-5">
        <FormField label="題" required hint="100文字まで" error={form.formState.errors.title?.message}>
          {(p) => <input {...p} {...form.register("title")} className="input" />}
        </FormField>
        <FormField label="本文" required hint={`残り ${2000 - countChars(body)} 文字`} error={form.formState.errors.body?.message}>
          {(p) => <textarea {...p} {...form.register("body")} rows={8} className="input" />}
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={goBack} className="btn-secondary">
            キャンセル
          </button>
          <button type="submit" disabled={Boolean(reason)} aria-describedby={reason ? "announce-reason" : undefined} className="btn-primary">
            送る
          </button>
        </div>
        {reason && (
          <p id="announce-reason" className="text-right text-xs text-slate-600">
            {reason}
          </p>
        )}
      </form>
      {confirming && (
        <ConfirmDialog
          title="お知らせの確認"
          confirmLabel="送る"
          onClose={() => setConfirming(null)}
          onConfirm={async () => {
            try {
              const sent = await api.announcements.send(id, announcementSchema.parse(confirming));
              guard.done();
              toast(`お知らせを送りました（${sent.recipientCount}人）`);
              void queryClient.invalidateQueries({ queryKey: ["announcements", id] });
              await queryClient.invalidateQueries({ queryKey: ["events"] });
              void queryClient.invalidateQueries({ queryKey: ["notifications"] });
              navigate(`/events/${id}#announcements`, { replace: true });
            } catch (err) {
              toast(errorMessage(err, { useServerMessage: true }), "error");
              throw err;
            }
          }}
        >
          申し込み中の {e.registeredCount}人に、アプリの通知とメールで送ります。送ったあとは直せません。
        </ConfirmDialog>
      )}
      {guard.dialog}
    </main>
  );
}
