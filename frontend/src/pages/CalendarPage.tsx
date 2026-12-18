import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import listPlugin from "@fullcalendar/react/list";
import jaLocale from "@fullcalendar/react/locales/ja";
import "@fullcalendar/react/skeleton.css";
import classicTheme from "@fullcalendar/react/themes/classic";
import "@fullcalendar/react/themes/classic/palette.css";
import "@fullcalendar/react/themes/classic/theme.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useNavigate, useSearchParams } from "react-router";
import "temporal-polyfill/global";
import { api } from "../api";
import type { CalendarItem } from "../api/types";
import { useToast } from "../components/toast-context";
import { jstDateKey, TIME_ZONE } from "../lib/datetime";

const COLORS: Record<CalendarItem["role"], string> = {
  REGISTERED: "#047857",
  ORGANIZER: "#6d28d9",
  NONE: "#4f46e5",
};
/** 色だけに頼らず、文字でも示す(画面設計 11章) */
const PREFIX: Record<CalendarItem["role"], string> = { REGISTERED: "✓ ", ORGANIZER: "★主催 ", NONE: "" };

function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(max-width: 767px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
  );
}

/** S-10 カレンダー(F-60、F-61) */
export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isPhone = useIsPhone();
  const scope = params.get("scope") === "mine" ? "mine" : "all";
  const view = params.get("view") === "week" ? "week" : "month";
  const date = params.get("date") ?? undefined;
  const [truncated, setTruncated] = useState(false);

  // スマートフォンでは、週の表示の代わりに日ごとの一覧にする
  const weekView = isPhone ? "listWeek" : "timeGridWeek";
  const initialView = view === "week" ? weekView : "dayGridMonth";

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const events = useCallback(
    async (info: { start: Date; end: Date }) => {
      try {
        const result = await api.calendar(info.start.toISOString(), info.end.toISOString(), scope);
        setTruncated(result.truncated);
        return result.items.map((e) => ({
          id: e.id,
          title: `${PREFIX[e.role]}${e.status === "CANCELED" ? "【中止】" : e.status === "DRAFT" ? "【下書き】" : ""}${e.title}`,
          start: e.startsAt,
          end: e.endsAt,
          color: COLORS[e.role],
        }));
      } catch {
        toast("カレンダーを読み込めませんでした", "error");
        return [];
      }
    },
    [scope, toast],
  );

  return (
    <main>
      <title>カレンダー | イベント予約管理</title>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">カレンダー</h1>
        <fieldset className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
          <legend className="sr-only">表示するイベント</legend>
          {[
            { value: "all", label: "すべてのイベント" },
            { value: "mine", label: "自分の予定" },
          ].map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={scope === s.value}
              onClick={() => setParam({ scope: s.value === "all" ? null : s.value })}
              className={`rounded px-3 py-1.5 text-sm ${scope === s.value ? "bg-indigo-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {s.label}
            </button>
          ))}
        </fieldset>
      </div>
      {scope === "mine" && (
        <p className="mt-2 flex flex-wrap gap-4 text-sm">
          <span>
            <span className="mr-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: COLORS.REGISTERED }} />✓ 申し込み済み
          </span>
          <span>
            <span className="mr-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: COLORS.ORGANIZER }} />★ 主催
          </span>
        </p>
      )}
      {truncated && (
        <p role="alert" className="mt-2 text-sm text-amber-800">
          表示しきれないイベントがあります。週の表示か、探す画面をお使いください
        </p>
      )}
      <div className="card mt-4 p-2 sm:p-4">
        <FullCalendar
          key={`${scope}-${initialView}`}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, classicTheme]}
          locale={jaLocale}
          // パソコンの時間帯の設定にかかわらず、日本時間で並べる(機能定義書 07 2章)
          timeZone={TIME_ZONE}
          initialView={initialView}
          initialDate={date}
          headerToolbar={{ start: "prev,next today", center: "title", end: `dayGridMonth,${weekView}` }}
          // 今日・月・週の文字は日本語の設定にある。スマホの週の一覧だけ「週」と出す
          buttons={{ listWeek: { text: "週" } }}
          height="auto"
          dayMaxEvents={3}
          events={events}
          datesSet={(info) => {
            const nextView = info.view.type === "dayGridMonth" ? null : "week";
            // URL には日本時間の日付を残す(UTC の日付にすると、12月1日 0:00 が「11月30日」になり、前の月に戻ってしまう)
            const anchor = jstDateKey(info.view.currentStart.toISOString());
            if ((params.get("view") ?? null) !== nextView || params.get("date") !== anchor) setParam({ view: nextView, date: anchor });
          }}
          eventClick={(info) => {
            info.jsEvent.preventDefault();
            navigate(`/events/${info.event.id}`);
          }}
        />
      </div>
    </main>
  );
}
