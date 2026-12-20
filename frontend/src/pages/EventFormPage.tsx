import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useId, useRef, useState } from "react";
import { Controller, type Resolver, useForm, useWatch } from "react-hook-form";
import { useBlocker, useNavigate, useParams } from "react-router";
import { api } from "../api";
import { useCategories, useEvent } from "../api/queries";
import { ApiError, errorMessage, type EventInput, type EventItem } from "../api/types";
import { BackLink } from "../components/BackLink";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DateTimeInput } from "../components/DateTimeInput";
import { FormField } from "../components/FormField";
import { QueryPending } from "../components/QueryPending";
import { useToast } from "../components/toast-context";
import { isoToJstLocal, jstLocalToIso, toIsoUtc, toJst } from "../lib/datetime";
import { eventFormSchema, normalizeTag, tagError, toEventInput, type EventFormValues } from "../schemas/event";
import { countChars } from "../schemas/text";
import { NotFoundPage } from "./NotFoundPage";

/** S-5 イベントの作成・編集(F-10、F-13、F-16〜F-18) */
export function EventFormPage() {
  const { id } = useParams();
  if (!id) return <EventForm />;
  return <EditEvent id={id} />;
}

function EditEvent({ id }: { id: string }) {
  const query = useEvent(id);
  if (query.error instanceof ApiError && query.error.code === "NOT_FOUND") return <NotFoundPage what="イベント" />;
  if (!query.data) return <QueryPending query={query} />;
  // 主催者でない人が編集の URL を開いたときは S-14(画面設計 7章)
  if (!query.data.isOrganizer) return <NotFoundPage what="イベント" />;
  return <EventForm event={query.data} />;
}

function toFormValues(e?: EventItem): EventFormValues {
  if (!e) {
    return { title: "", categoryId: "", tags: [], startsAt: "", endsAt: "", deadlineAt: "", format: "VENUE", venue: "", onlineUrl: "", capacity: "", description: "" };
  }
  return {
    title: e.title,
    categoryId: String(e.category.id),
    tags: e.tags,
    startsAt: isoToJstLocal(e.startsAt),
    endsAt: isoToJstLocal(e.endsAt),
    // 締め切りが開始と同じなら、空として見せる
    deadlineAt: e.deadlineAt === e.startsAt ? "" : isoToJstLocal(e.deadlineAt),
    format: e.format,
    venue: e.venue ?? "",
    onlineUrl: e.onlineUrl ?? "",
    capacity: String(e.capacity),
    description: e.description,
  };
}

function EventForm({ event }: { event?: EventItem }) {
  const editing = Boolean(event);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const categories = useCategories();
  const publishRef = useRef(false);
  const [pendingSave, setPendingSave] = useState<EventInput | null>(null);
  // 保存したあとの移動は止めない。state は移動のときにまだ変わっていないので、ref で持つ
  const savedRef = useRef(false);

  // チェックのたびに「今」を取り直す。公開のボタンを押したかは ref で読む
  const resolver = useCallback<Resolver<EventFormValues>>(
    (values, ctx, opts) =>
      (zodResolver(
        eventFormSchema({
          now: new Date(),
          // 作るとき・公開するとき・公開中の日時を変えるときは、開始が今より後であること
          requireFutureStart: !editing || publishRef.current || event?.status === "PUBLISHED",
          registeredCount: event?.registeredCount,
        }),
      ) as unknown as Resolver<EventFormValues>)(values, ctx, opts),
    [editing, event],
  );
  const form = useForm<EventFormValues>({ resolver, defaultValues: toFormValues(event) });
  const { errors, isSubmitting, isDirty } = form.formState;
  const format = useWatch({ control: form.control, name: "format" });
  const description = useWatch({ control: form.control, name: "description" });
  const tags = useWatch({ control: form.control, name: "tags" });

  // 書きかけのまま画面を離れようとしたら確かめる(画面設計 4章)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => isDirty && !savedRef.current && currentLocation.pathname !== nextLocation.pathname);

  const save = async (input: EventInput, publish: boolean) => {
    try {
      let result: EventItem;
      if (event) {
        result = await api.events.update(event.id, input);
        if (publish) result = await api.events.publish(event.id);
      } else result = await api.events.create(input, publish);
      savedRef.current = true;
      toast(event ? (publish ? "公開しました" : "保存しました") : publish ? "公開しました" : "下書きで保存しました");
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer"] });
      navigate(`/events/${result.id}`, { replace: true });
    } catch (e) {
      // 項目ごとの文言は、その欄の下に出す(定員が少なすぎるなど。UI-18)
      if (e instanceof ApiError && e.fields) {
        for (const [name, m] of Object.entries(e.fields))
          form.setError(name as keyof EventFormValues, { message: m[0] }, { shouldFocus: true });
      }
      // 直せない理由(始まった、中止した)は、サーバーの文言で出す(UI-19)
      else toast(errorMessage(e, { useServerMessage: true }), "error");
    }
  };

  const submit = (publish: boolean) => {
    publishRef.current = publish;
    void form.handleSubmit(async (values) => {
        const input = toEventInput(values);
        // 公開中で、日時・会場・URL が変わるときは、参加者に知らせることを確かめる(画面設計 7章)
        const changed =
          event?.status === "PUBLISHED" &&
          event.registeredCount > 0 &&
          (event.startsAt !== input.startsAt || event.endsAt !== input.endsAt || event.format !== input.format ||
            event.venue !== input.venue || event.onlineUrl !== input.onlineUrl);
        if (changed) setPendingSave(input);
        else await save(input, publish);
      })();
  };

  /** 開始を入れたら、終了の初期値を「開始の2時間後」にする */
  const onStartChange = (value: string) => {
    const iso = jstLocalToIso(value);
    if (iso && !form.getValues("endsAt")) {
      form.setValue("endsAt", isoToJstLocal(toIsoUtc(new Date(toJst(iso).getTime() + 2 * 3_600_000))), { shouldDirty: true });
    }
  };

  const descLen = countChars(description.trim());

  return (
    <main>
      <title>{`${editing ? "イベントを直す" : "イベントを作る"} | イベント予約管理`}</title>
      <BackLink />
      <h1 className="mt-2 text-2xl font-bold">{editing ? "イベントを直す" : "イベントを作る"}</h1>
      <p className="mt-1 text-sm text-slate-600">日時はすべて日本時間で入力します。</p>

      <form noValidate onSubmit={(e) => e.preventDefault()} className="card mt-4 space-y-5 p-5 sm:p-6">
        <FormField label="タイトル" required error={errors.title?.message}>
          {(p) => <input {...p} {...form.register("title")} className="input" />}
        </FormField>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="カテゴリ" required error={errors.categoryId?.message}>
            {(p) => (
              <select {...p} {...form.register("categoryId")} className="input">
                <option value="">選んでください</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <TagInput value={tags} onChange={(t) => form.setValue("tags", t, { shouldDirty: true })} />
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <FormField label="開始の日時" required error={errors.startsAt?.message}>
            {(p) => (
              <Controller
                control={form.control}
                name="startsAt"
                render={({ field }) => (
                  <DateTimeInput
                    label="開始の日時"
                    fieldProps={p}
                    value={field.value}
                    onBlur={field.onBlur}
                    onChange={(v) => {
                      field.onChange(v);
                      onStartChange(v);
                    }}
                  />
                )}
              />
            )}
          </FormField>
          <FormField label="終了の日時" required error={errors.endsAt?.message}>
            {(p) => (
              <Controller
                control={form.control}
                name="endsAt"
                render={({ field }) => (
                  <DateTimeInput label="終了の日時" fieldProps={p} value={field.value} onBlur={field.onBlur} onChange={field.onChange} />
                )}
              />
            )}
          </FormField>
          <FormField label="申込の締め切り" hint="空のときは開始の日時が締め切りになります" error={errors.deadlineAt?.message}>
            {(p) => (
              <Controller
                control={form.control}
                name="deadlineAt"
                render={({ field }) => (
                  <DateTimeInput label="申込の締め切り" fieldProps={p} value={field.value} onBlur={field.onBlur} onChange={field.onChange} />
                )}
              />
            )}
          </FormField>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">
            開催形式<span className="ml-1 text-xs text-red-700">必須</span>
          </legend>
          <div className="mt-2 flex gap-6">
            <label className="flex items-center gap-2">
              <input type="radio" value="VENUE" {...form.register("format")} className="h-4 w-4" /> 会場
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" value="ONLINE" {...form.register("format")} className="h-4 w-4" /> オンライン
            </label>
          </div>
        </fieldset>
        {format === "VENUE" ? (
          <FormField label="会場" required error={errors.venue?.message}>
            {(p) => <input {...p} {...form.register("venue")} placeholder="例：東京都渋谷区〇〇 1-2-3 〇〇ビル 5F" className="input" />}
          </FormField>
        ) : (
          <FormField label="参加用の URL" required hint="申し込んだ人と主催者にだけ表示されます" error={errors.onlineUrl?.message}>
            {(p) => <input {...p} {...form.register("onlineUrl")} type="url" placeholder="https://" className="input" />}
          </FormField>
        )}

        <FormField
          label="定員"
          required
          hint={event ? `今の参加者は ${event.registeredCount}人です` : "1〜1000人"}
          error={errors.capacity?.message}
        >
          {(p) => <input {...p} {...form.register("capacity")} type="number" inputMode="numeric" min={1} max={1000} className="input max-w-40" />}
        </FormField>

        <FormField label="説明" required hint={`残り ${5000 - descLen} 文字`} error={errors.description?.message}>
          {(p) => <textarea {...p} {...form.register("description")} rows={8} className="input" />}
        </FormField>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-5">
          {editing ? (
            <>
              <button type="button" onClick={() => navigate(-1)} className="btn-secondary">
                キャンセル
              </button>
              {event?.status === "DRAFT" && (
                <button type="button" disabled={isSubmitting} onClick={() => submit(true)} className="btn-secondary">
                  保存して公開する
                </button>
              )}
              <button type="button" disabled={isSubmitting} onClick={() => submit(false)} className="btn-primary">
                保存する
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={isSubmitting} onClick={() => submit(false)} className="btn-secondary">
                下書きで保存
              </button>
              <button type="button" disabled={isSubmitting} onClick={() => submit(true)} className="btn-primary">
                公開する
              </button>
            </>
          )}
        </div>
      </form>

      {pendingSave && event && (
        <ConfirmDialog
          title="変更の確認"
          confirmLabel="保存する"
          onClose={() => setPendingSave(null)}
          onConfirm={() => save(pendingSave, false)}
        >
          参加者（{event.registeredCount}人）に変更を知らせます。保存しますか？
        </ConfirmDialog>
      )}
      {blocker.state === "blocked" && (
        <ConfirmDialog title="書きかけの確認" confirmLabel="移る" onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()}>
          入力した内容は保存されません。移りますか？
        </ConfirmDialog>
      )}
    </main>
  );
}

/** タグの入力。入れて Enter で札にする。今あるタグを候補に出す。5つで入力欄を押せなくする(画面設計 7章) */
function TagInput({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listId = useId();
  const inputId = useId();
  const suggestions = useQuery({
    queryKey: ["tags", normalizeTag(text)],
    queryFn: () => api.tags(text),
    enabled: normalizeTag(text).length > 0,
  });
  const add = () => {
    const err = tagError(text, value);
    if (err) return setError(err);
    const t = normalizeTag(text);
    if (t) onChange([...value, t]);
    setText("");
    setError(null);
  };
  const full = value.length >= 5;
  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium">
        タグ <span className="text-xs text-slate-500">（5つまで）</span>
      </label>
      <input
        id={inputId}
        value={text}
        disabled={full}
        list={listId}
        aria-invalid={Boolean(error)}
        aria-describedby={`${inputId}-note`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            add();
          }
        }}
        placeholder={full ? "タグは5つまでです" : "入れて Enter"}
        className="input"
      />
      <datalist id={listId}>
        {suggestions.data?.filter((s) => !value.includes(s)).map((s) => <option key={s} value={s}>{s}</option>)}
      </datalist>
      <p id={`${inputId}-note`} role={error ? "alert" : undefined} className={`mt-1 text-sm ${error ? "text-red-700" : "text-slate-500"}`}>
        {error ?? "1つ20文字まで。空白と # は使えません"}
      </p>
      {value.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {value.map((t) => (
            <button
              key={t}
              type="button"
              aria-label={`タグ ${t} を外す`}
              onClick={() => onChange(value.filter((x) => x !== t))}
              className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800 hover:bg-indigo-100"
            >
              #{t} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
