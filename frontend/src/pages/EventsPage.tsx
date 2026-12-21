import { useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router";
import { useCategories, useEventList } from "../api/queries";
import type { EventQuery } from "../api/types";
import { DatePicker } from "../components/DatePicker";
import { EventCard } from "../components/EventCard";
import { InfiniteList } from "../components/InfiniteList";
import { Tooltip } from "../components/Tooltip";
import { useToast } from "../components/toast-context";
import { HINT } from "../lib/button-hints";
import { filterCount, parseEventQuery, toSearchParams } from "../lib/event-query";

const SORTS = [
  { value: "start", label: "開始の早い順" },
  { value: "new", label: "新しく作られた順" },
  { value: "popular", label: "申込の多い順" },
] as const;

/** S-3 イベントを探す(F-11、F-20〜F-24) */
export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const { query, dropped } = parseEventQuery(params);
  const list = useEventList(query);
  const categories = useCategories();
  const toast = useToast();
  const [keyword, setKeyword] = useState(query.q ?? "");
  const [openFilters, setOpenFilters] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const fromId = useId();
  const toId = useId();

  // URL の条件の形がおかしかったら、その条件を外して読み直す(機能定義書 03 5章)
  useEffect(() => {
    if (!dropped) return;
    toast("検索の条件に誤りがあったため、一部の条件を外しました", "error");
    setParams(toSearchParams(query), { replace: true });
  }, [dropped, query, setParams, toast]);
  // 戻る・進むで URL が変わったら、入力欄も合わせる(描いている間に合わせ、二度描きを防ぐ)
  const [syncedQ, setSyncedQ] = useState(query.q);
  if (syncedQ !== query.q) {
    setSyncedQ(query.q);
    setKeyword(query.q ?? "");
  }

  const update = (patch: Partial<EventQuery>) => setParams(toSearchParams({ ...query, ...patch }));
  const addTag = (t: string) => {
    if (!(query.tag ?? []).includes(t)) update({ tag: [...(query.tag ?? []), t].slice(0, 5) });
  };
  const setDate = (key: "from" | "to", value: string) => {
    const next = { ...query, [key]: value || undefined };
    if (next.from && next.to && next.from > next.to) {
      setRangeError("日付の範囲が正しくありません");
      return;
    }
    setRangeError(null);
    setParams(toSearchParams(next));
  };

  const chips: { label: string; remove: Partial<EventQuery> }[] = [
    ...(query.q ? [{ label: `「${query.q}」`, remove: { q: undefined } }] : []),
    ...(query.category
      ? [{ label: categories.data?.find((c) => c.slug === query.category)?.name ?? query.category, remove: { category: undefined } }]
      : []),
    ...(query.tag ?? []).map((t) => ({ label: `#${t}`, remove: { tag: query.tag!.filter((x) => x !== t) } })),
    ...(query.from || query.to ? [{ label: `${query.from ?? ""}〜${query.to ?? ""}`, remove: { from: undefined, to: undefined } }] : []),
    ...(query.format ? [{ label: query.format === "VENUE" ? "会場" : "オンライン", remove: { format: undefined } }] : []),
    ...(query.available ? [{ label: "空きあり", remove: { available: undefined } }] : []),
  ];
  const count = filterCount(query);

  return (
    <main>
      <title>イベントを探す | イベント予約管理</title>
      <h1 className="sr-only">イベントを探す</h1>

      <search aria-label="検索の条件" className="card block p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: keyword.trim() || undefined });
          }}
          className="flex gap-2"
        >
          <label htmlFor="keyword" className="sr-only">
            キーワード
          </label>
          <input
            id="keyword"
            value={keyword}
            maxLength={100}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="キーワードで探す（例：React 入門）"
            className="input mt-0 flex-1"
          />
          <button type="submit" className="btn-primary">
            探す
          </button>
        </form>

        <div className="mt-3 flex items-center justify-between gap-2 md:hidden">
          <Tooltip text={HINT.filters} align="start">
            <button type="button" aria-expanded={openFilters} onClick={() => setOpenFilters((o) => !o)} className="btn-secondary whitespace-nowrap">
              絞り込み{count > 0 && `（${count}）`} {openFilters ? "▴" : "▾"}
            </button>
          </Tooltip>
          {!query.past && <SortSelect value={query.sort ?? "start"} onChange={(s) => update({ sort: s })} />}
        </div>

        <div className={`${openFilters ? "grid" : "hidden"} mt-3 grid-cols-1 gap-3 md:flex md:flex-wrap md:items-end`}>
          <label className="text-sm">
            カテゴリ
            <select value={query.category ?? ""} onChange={(e) => update({ category: e.target.value || undefined })} className="input">
              <option value="">すべて</option>
              {categories.data?.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            開催形式
            <select
              value={query.format ?? ""}
              onChange={(e) => update({ format: (e.target.value || undefined) as EventQuery["format"] })}
              className="input"
            >
              <option value="">すべて</option>
              <option value="VENUE">会場</option>
              <option value="ONLINE">オンライン</option>
            </select>
          </label>
          <fieldset className="text-sm">
            <legend>日付（開始日）</legend>
            {/* 自前のカレンダー(CR-007 と同じ部品。CR-008) */}
            <div className="flex items-center gap-1">
              <label htmlFor={fromId} className="sr-only">
                この日から
              </label>
              <DatePicker
                label="この日から"
                fieldProps={{ id: fromId, "aria-invalid": Boolean(rangeError) }}
                value={query.from ?? ""}
                onChange={(v) => setDate("from", v)}
              />
              <span aria-hidden="true">〜</span>
              <label htmlFor={toId} className="sr-only">
                この日まで
              </label>
              <DatePicker
                label="この日まで"
                fieldProps={{ id: toId, "aria-invalid": Boolean(rangeError) }}
                value={query.to ?? ""}
                onChange={(v) => setDate("to", v)}
                align="end"
              />
            </div>
          </fieldset>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={Boolean(query.available)} onChange={(e) => update({ available: e.target.checked || undefined })} className="h-4 w-4" />
            空きあり
          </label>
          <div className="hidden pb-0.5 md:ml-auto md:flex">
            {!query.past && <SortSelect value={query.sort ?? "start"} onChange={(s) => update({ sort: s })} />}
          </div>
        </div>
        {rangeError && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {rangeError}
          </p>
        )}

        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <Tooltip key={c.label} text={HINT.removeFilter} align="start">
                <button
                  type="button"
                  onClick={() => update(c.remove)}
                  aria-label={`条件「${c.label}」を消す`}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs text-indigo-800 hover:bg-indigo-100"
                >
                  {c.label} ×
                </button>
              </Tooltip>
            ))}
            <button type="button" onClick={() => setParams(toSearchParams({ past: query.past }))} className="text-xs text-slate-600 underline">
              条件をすべて消す
            </button>
          </div>
        )}
      </search>

      <div role="tablist" aria-label="開催の時期" className="mt-4 flex gap-1 border-b border-slate-200">
        {[
          { past: false, label: "これから開催" },
          { past: true, label: "過去のイベント" },
        ].map((t) => (
          <button
            key={t.label}
            role="tab"
            type="button"
            aria-selected={Boolean(query.past) === t.past}
            onClick={() => update({ past: t.past || undefined })}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${
              Boolean(query.past) === t.past ? "border-indigo-600 font-bold text-indigo-800" : "border-transparent text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <InfiniteList
          query={list}
          render={(e) => <EventCard event={e} onTagClick={addTag} />}
          empty={
            <div className="card p-8 text-center">
              <p>条件に合うイベントはありません</p>
              {chips.length > 0 && (
                <button type="button" onClick={() => setParams(toSearchParams({ past: query.past }))} className="btn-secondary mt-3">
                  条件を消す
                </button>
              )}
            </div>
          }
        />
      </div>
    </main>
  );
}

function SortSelect({ value, onChange }: { value: string; onChange: (v: EventQuery["sort"]) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="shrink-0">並べ替え</span>
      <Tooltip text={HINT.sort} align="end">
        <select value={value} onChange={(e) => onChange(e.target.value as EventQuery["sort"])} className="input mt-0 py-1.5">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </Tooltip>
    </label>
  );
}
