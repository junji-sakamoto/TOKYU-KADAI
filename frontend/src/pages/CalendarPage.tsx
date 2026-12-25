import type { CalendarApi, EventClickInfo, EventInput, EventSourceFuncInfo } from "@fullcalendar/react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import listPlugin from "@fullcalendar/react/list";
import jaLocale from "@fullcalendar/react/locales/ja";
import "@fullcalendar/react/skeleton.css";
import classicTheme from "@fullcalendar/react/themes/classic";
import "@fullcalendar/react/themes/classic/palette.css";
import "@fullcalendar/react/themes/classic/theme.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { type CSSProperties, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate, useSearchParams } from "react-router";
import "temporal-polyfill/global";
import { api } from "../api";
import { ApiError } from "../api/types";
import { ToolbarTips } from "../components/ToolbarTips";
import { Tooltip } from "../components/Tooltip";
import { calendarMoveHint, HINT, withReason } from "../lib/button-hints";
import { CALENDAR_COLORS, toCalendarEvent } from "../lib/calendar-event";
import { jstDateKey, TIME_ZONE } from "../lib/datetime";

// FullCalendar に渡す設定は、描き直すたびに新しく作らない(部品が前と比べる手間を減らす)
const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, classicTheme];
const PHONE_QUERY = "(max-width: 767px)";
function subscribePhone(callback: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
function useIsPhone() {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches);
}

/** S-10 カレンダー(F-60、F-61。機能定義書 07) */
export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const scope = params.get("scope") === "mine" ? "mine" : "all";
  const view = params.get("view") === "week" ? "week" : "month";
  const date = params.get("date") ?? undefined;
  const [truncated, setTruncated] = useState(false);
  const [failed, setFailed] = useState(false);
  // 今日を表示しているとき、「今日」は押せない
  const [showsToday, setShowsToday] = useState(false);
  const tipId = useId();
  const toolbarRef = useRef(new Map<string, HTMLElement>());
  const calendarRef = useRef<{ getApi(): CalendarApi } | null>(null);
  const resetRef = useRef<"none" | "pending" | "done">("none");

  // スマートフォンでは、週の表示の代わりに日ごとの一覧にする
  const weekView = isPhone ? "listWeek" : "timeGridWeek";
  const initialView = view === "week" ? weekView : "dayGridMonth";
  const headerToolbar = useMemo(
    () => ({ start: "prev,next today", center: "title", end: `dayGridMonth,${weekView}` }),
    [weekView],
  );

  // 「週」を押したとき、表示中の月に今日が入っていれば、今日の週を出す(機能定義書 07 3章、CR-011)。
  // 何もしないと、URL の日付(その月の1日)から描き直したあとは、月の最初の週が出る。ほかの月では FullCalendar に任せる
  const buttons = useMemo(() => {
    const click = (ev: MouseEvent) => {
      const calendar = calendarRef.current?.getApi();
      if (calendar?.view.type !== "dayGridMonth") return;
      const today = jstDateKey(new Date().toISOString());
      const shownMonth = jstDateKey(calendar.view.currentStart.toISOString()).slice(0, 7);
      if (shownMonth !== today.slice(0, 7)) return;
      // FullCalendar の元の動き(覚えている日付の週を出す)を止める
      ev.preventDefault();
      calendar.changeView(weekView, today);
    };
    // 今日・月・週の文字は日本語の設定にある。スマホの週の一覧だけ「週」と出す
    // 説明(ToolbarTips)を出すため、FullCalendar が描いたボタンを受け取る
    const tip = (name: string) => ({
      didMount: ({ el }: { el: HTMLElement }) => {
        toolbarRef.current.set(name, el);
        el.setAttribute("aria-describedby", `${tipId}-${name}`);
      },
    });
    return {
      prev: tip("prev"),
      next: tip("next"),
      // 押せないボタンはマウスの動きを止めてしまうので、外側に通す
      today: { ...tip("today"), class: (info: { isDisabled: boolean }) => (info.isDisabled ? "pointer-events-none" : "") },
      dayGridMonth: tip("month"),
      timeGridWeek: { ...tip("week"), click },
      listWeek: { ...tip("week"), text: "週", click },
    };
  }, [weekView, tipId, calendarRef, toolbarRef]);
  const move = calendarMoveHint(view);
  const hints = {
    ...move,
    today: withReason(move.today, showsToday ? "いま表示しています" : null),
    month: HINT.calendarMonth,
    week: HINT.calendarWeek,
  };

  // 関数の中から、いつも新しい URL の値を読む(関数そのものは作り直さない)
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  const setParam = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(paramsRef.current);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      paramsRef.current = next;
      setParams(next, { replace: true });
    },
    [setParams],
  );

  // FullCalendar は、この関数が別物になったときだけ読み直す。表示するイベント(scope)が変わったときだけ作り直す。
  // FullCalendar は、画面に出す前の描き始めの段階で読み込みを始める。失敗をお知らせ(toast)で出すと、上の部品が描き直され、
  // まだ画面に出ていない描きかけが捨てられて、また読み込む…をくり返し、「読み込み中…」のまま止まっていた(段階6の確認で
  // 見つかった件)。失敗は、この画面の中の文言と「再読み込み」ボタンで出す(機能定義書 07 5章)
  const events = useCallback(
    async (info: EventSourceFuncInfo): Promise<EventInput[]> => {
      try {
        const result = await api.calendar(info.start.toISOString(), info.end.toISOString(), scope);
        setFailed(false);
        setTruncated(result.truncated);
        return result.items.map(toCalendarEvent);
      } catch (error) {
        // 期間の指定がおかしい(URL の日付を手で変えたなど)ときは、今月に戻して読み直す(機能定義書 07 5章)
        // 戻すのは1回だけ(今月でも断られるなら、くり返さず「読み込めませんでした」を出す)。
        // 描き始めは同じ期間を2回読むことがあるので、戻す前に届いた2回目の断りは数えない
        if (error instanceof ApiError && error.status === 400 && resetRef.current !== "done") {
          if (resetRef.current === "none") {
            resetRef.current = "pending";
            setTimeout(() => {
              resetRef.current = "done";
              calendarRef.current?.getApi().changeView("dayGridMonth", new Date());
            });
          }
          return [];
        }
        setFailed(true);
        return [];
      }
    },
    [scope, calendarRef],
  );

  const datesSet = useCallback(
    (info: { view: { type: string; currentStart: Date; currentEnd: Date } }) => {
      const nextView = info.view.type === "dayGridMonth" ? null : "week";
      // URL には日本時間の日付を残す(UTC の日付にすると、12月1日 0:00 が「11月30日」になり、前の月に戻ってしまう)
      const anchor = jstDateKey(info.view.currentStart.toISOString());
      // FullCalendar は、描いている途中にこれを呼ぶことがある。描いている途中に URL を変えると、React が描きかけを
      // 捨ててやり直し、そのあいだに読んだイベントが出ないことがあるので、描き終わってから変える
      setTimeout(() => {
        const now = new Date();
        setShowsToday(info.view.currentStart <= now && now < info.view.currentEnd);
        const current = paramsRef.current;
        if ((current.get("view") ?? null) !== nextView || current.get("date") !== anchor) setParam({ view: nextView, date: anchor });
      });
    },
    [setParam],
  );

  const eventClick = useCallback(
    (info: EventClickInfo) => {
      info.jsEvent.preventDefault();
      navigate(`/events/${info.event.id}`);
    },
    [navigate],
  );

  return (
    <main>
      <title>カレンダー | イベント予約管理</title>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">カレンダー</h1>
        <fieldset className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
          <legend className="sr-only">表示するイベント</legend>
          {[
            { value: "all", label: "すべてのイベント", hint: HINT.calendarAll },
            { value: "mine", label: "自分の予定", hint: HINT.calendarMine },
          ].map((s) => (
            <Tooltip key={s.value} text={s.hint} side="bottom" align="end">
              <button
                type="button"
                aria-pressed={scope === s.value}
                onClick={() => setParam({ scope: s.value === "all" ? null : s.value })}
                className={`rounded px-3 py-1.5 text-sm ${scope === s.value ? "bg-indigo-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}
              >
                {s.label}
              </button>
            </Tooltip>
          ))}
        </fieldset>
      </div>
      {scope === "mine" && (
        <p className="mt-2 flex flex-wrap gap-4 text-sm">
          <span>
            <span className="mr-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: CALENDAR_COLORS.REGISTERED }} />✓ 申し込み済み
          </span>
          <span>
            <span className="mr-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: CALENDAR_COLORS.ORGANIZER }} />★ 主催
          </span>
        </p>
      )}
      {failed && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm text-red-700">
          カレンダーを読み込めませんでした
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-1 text-slate-700 hover:bg-slate-100"
            onClick={() => calendarRef.current?.getApi().refetchEvents()}
          >
            再読み込み
          </button>
        </div>
      )}
      {truncated && !failed && (
        <p role="alert" className="mt-2 text-sm text-amber-800">
          表示しきれないイベントがあります。週の表示か、探す画面をお使いください
        </p>
      )}
      {/* 前後の月の日付は、FullCalendar のままだと薄すぎて読みにくい(色の濃さの比 2.5)。読める濃さ(4.8)にする(非機能要件 5章) */}
      <div className="card mt-4 p-2 sm:p-4" style={{ "--fc-classic-faint-foreground": "#6b7280" } as CSSProperties}>
        <ToolbarTips id={tipId} hints={hints} buttonsRef={toolbarRef}>
          <FullCalendar
            ref={calendarRef}
            key={`${scope}-${initialView}`}
            plugins={PLUGINS}
            locale={jaLocale}
            // パソコンの時間帯の設定にかかわらず、日本時間で並べる(機能定義書 07 2章)
            timeZone={TIME_ZONE}
            initialView={initialView}
            initialDate={date}
            headerToolbar={headerToolbar}
            buttons={buttons}
            height="auto"
            dayMaxEvents={3}
            events={events}
            datesSet={datesSet}
            eventClick={eventClick}
          />
        </ToolbarTips>
      </div>
    </main>
  );
}
