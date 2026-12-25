import { zodResolver } from "@hookform/resolvers/zod";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { errorMessage } from "../api/types";
import { ComposeToggle } from "../components/ComposeToggle";
import { FormField } from "../components/FormField";
import { InfiniteList } from "../components/InfiniteList";
import { InquiryStatusBadge } from "../components/InquiryBadges";
import { useLeaveGuard } from "../components/LeaveGuard";
import { useToast } from "../components/toast-context";
import { formatShort } from "../lib/datetime";
import { INQUIRY_CATEGORY_LABEL, inquirySchema, type InquiryValues } from "../schemas/communication";
import { countChars } from "../schemas/text";

/** S-16 問い合わせ(F-82。画面設計 16.3) */
export function InquiriesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useInfiniteQuery({
    queryKey: ["inquiries", "mine"],
    queryFn: ({ pageParam }) => api.inquiries.mine(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const form = useForm<InquiryValues>({
    resolver: zodResolver(inquirySchema),
    defaultValues: { category: "" as InquiryValues["category"], subject: "", body: "" },
  });
  const guard = useLeaveGuard(form.formState.isDirty);
  const body = useWatch({ control: form.control, name: "body" });
  const { errors, isSubmitting } = form.formState;

  const send = async (v: InquiryValues) => {
    try {
      const created = await api.inquiries.create(inquirySchema.parse(v));
      guard.done();
      toast("問い合わせを送りました");
      void queryClient.invalidateQueries({ queryKey: ["inquiries"] });
      navigate(`/inquiries/${created.id}`);
    } catch (e) {
      toast(errorMessage(e, { useServerMessage: true }), "error");
    }
  };

  return (
    <main>
      <title>問い合わせ | イベント予約管理</title>
      <h1 className="text-2xl font-bold">運営への問い合わせ</h1>
      <p className="mt-1 text-sm text-slate-600">不具合の報告、要望、そのほかの質問を、運営に送れます。返信は通知でお知らせします。</p>

      <div className="mt-4 max-w-xl">
        <ComposeToggle openLabel="＋ 新しく問い合わせる" dirty={form.formState.isDirty} onDiscard={() => form.reset()}>
          {({ cancelButton }) => (
            <form onSubmit={(e) => void form.handleSubmit(send)(e)} noValidate className="card space-y-5 p-5">
              <FormField label="種類" required error={errors.category?.message}>
                {(p) => (
                  <select {...p} {...form.register("category")} className="input">
                    <option value="">選んでください</option>
                    {Object.entries(INQUIRY_CATEGORY_LABEL).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
              <FormField label="題" required hint="100文字まで" error={errors.subject?.message}>
                {(p) => <input {...p} {...form.register("subject")} className="input" />}
              </FormField>
              <FormField label="本文" required hint={`残り ${2000 - countChars(body)} 文字`} error={errors.body?.message}>
                {(p) => <textarea {...p} {...form.register("body")} rows={6} className="input" />}
              </FormField>
              <p className="text-xs text-red-800">パスワードなど、秘密の情報は書かないでください。</p>
              <div className="flex justify-end gap-2">
                {cancelButton}
                <button type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? "送信中…" : "送る"}
                </button>
              </div>
            </form>
          )}
        </ComposeToggle>
      </div>

      <h2 className="mt-8 text-lg font-bold">自分の問い合わせ</h2>
      <div className="mt-3">
        <InfiniteList
          query={list}
          endText=""
          empty={<div className="card p-6 text-center text-sm">問い合わせはありません</div>}
          render={(i) => (
            <Link to={`/inquiries/${i.id}`} className="card block p-4 hover:bg-slate-50">
              <span className="flex flex-wrap items-center gap-2">
                <InquiryStatusBadge status={i.status} />
                <span className="text-xs text-slate-500">{INQUIRY_CATEGORY_LABEL[i.category]}</span>
                {i.hasNewReply && <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-xs font-bold text-white">新しい返信</span>}
              </span>
              <span className="mt-1 block font-bold">{i.subject}</span>
              <span className="mt-1 block text-xs text-slate-500">{formatShort(i.createdAt)}</span>
            </Link>
          )}
        />
      </div>
      {guard.dialog}
    </main>
  );
}
