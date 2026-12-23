import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { parseDateText } from "../lib/date-text";
import { HINT } from "../lib/button-hints";
import { nowJst } from "../lib/datetime";
import { Tooltip } from "./Tooltip";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

type Ym = { y: number; m: number }; // m は 0〜11

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const toText = (key: string) => key.replaceAll("-", "/");
const ymOf = (key: string): Ym => ({ y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) - 1 });
const daysIn = ({ y, m }: Ym) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** "2027-01-15" に n 日足す(時差の影響を受けないよう UTC で数える) */
function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return toKey(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

function addMonths({ y, m }: Ym, n: number): Ym {
  const t = new Date(Date.UTC(y, m + n, 1));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() };
}

function todayKey(): string {
  const now = nowJst();
  return toKey(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * 日付の欄と、自分で作ったカレンダー(CR-007)。
 * 欄を押すと開き、「－」「＋」で月を変え(マウスを当てると「前の月」「翌月」)、日を押すと選んで閉じる。
 * ×、Esc、外を押しても、Tab でほかへ移っても閉じる。手で打ち始めても閉じる(CR-008)。
 * 矢印で日を動かし、Enter で選べる。値は "2027-01-15"(ないときは "")
 */
export function DatePicker({
  value,
  onChange,
  onBlur,
  label,
  fieldProps,
  align = "start",
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  label: string;
  fieldProps: { id: string; "aria-invalid": boolean; "aria-describedby"?: string };
  /** カレンダーを欄の左端(start)と右端(end)のどちらにそろえて開くか。画面の右寄りの欄は end にする */
  align?: "start" | "end";
}) {
  const [text, setText] = useState(value ? toText(value) : "");
  const [lastValue, setLastValue] = useState(value);
  // 外から値が変わったとき(終了の初期値、条件の札の×で消したときなど)は、欄の文字を合わせる。
  // 手で打っている途中は、onChange の中で lastValue を先に合わせるので、ここでは消さない
  if (value !== lastValue) {
    setLastValue(value);
    setText(value ? toText(value) : "");
  }

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Ym>(() => ymOf(value || todayKey()));
  const [focused, setFocused] = useState(value || todayKey());
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const titleId = useId();

  /** 開く。キーボードで開いたときは、日の表に選ぶ印を移す */
  const show = (focusGrid = false) => {
    if (open) return;
    const start = value || todayKey();
    setView(ymOf(start));
    setFocused(start);
    moveFocus.current = focusGrid;
    setOpen(true);
  };
  const close = (backToInput = false) => {
    setOpen(false);
    if (backToInput) inputRef.current?.focus();
  };
  const pick = (key: string) => {
    setText(toText(key));
    setLastValue(key);
    onChange(key);
    close(true);
  };

  // 外を押したら、または Esc で閉じる
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      setOpen(false);
      inputRef.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // 矢印で動かした日(キーボードで開いたときは選んでいる日)に、選んでいる印(フォーカス)を移す
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  });

  const onGridKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const next = addDays(focused, step);
    moveFocus.current = true;
    setFocused(next);
    setView(ymOf(next));
  };

  const changeMonth = (n: number) => {
    const next = addMonths(view, n);
    setView(next);
    // 選んでいる日を、新しい月の同じ日(なければ月の終わり)にする
    const day = Math.min(Number(focused.slice(8, 10)), daysIn(next));
    setFocused(toKey(next.y, next.m, day));
  };

  const today = todayKey();
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const cells: (string | null)[] = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length: daysIn(view) }, (_, i) => toKey(view.y, view.m, i + 1)),
  ];

  return (
    <div
      ref={rootRef}
      // Tab などで、選んでいる印(フォーカス)が部品の外へ移ったら閉じる
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
      className="relative min-w-36 flex-[3] basis-36"
    >
      <div className="relative">
        <input
          {...fieldProps}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="2027/01/15"
          aria-haspopup="dialog"
          value={text}
          onClick={() => show()}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              show(true);
            }
          }}
          onChange={(e) => {
            // 手で打ち始めたら、カレンダーは閉じる(CR-008 の確認中の要望)
            setOpen(false);
            setText(e.target.value);
            const key = parseDateText(e.target.value);
            setLastValue(key ?? "");
            onChange(key ?? "");
            if (key) {
              setView(ymOf(key));
              setFocused(key);
            }
          }}
          onBlur={() => {
            // 欄を離れたら、"202731" のように打った日付も "2027/03/01" の形に書き直す(CR-009)。
            // 打っている途中は書き換えない
            const key = parseDateText(text);
            if (key) setText(toText(key));
            onBlur?.();
          }}
          className="input pr-10"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${label}のカレンダーを開く`}
          onClick={() => (open ? close(true) : show())}
          className="absolute top-1/2 right-1 mt-0.5 -translate-y-1/2 rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
        >
          📅
        </button>
      </div>

      {open && (
        <dialog
          open
          // カレンダーの中の何もないところ(年月の文字など)を押しても、印が部品の外へ出て閉じないようにする
          tabIndex={-1}
          aria-label={`${label}のカレンダー`}
          className={`absolute top-full ${align === "end" ? "right-0" : "left-0"} z-20 m-0 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-3 shadow-lg`}
        >
          <div className="flex items-center gap-1">
            <Tooltip text={HINT.prevMonth} align="start">
              <button type="button" aria-label="前の月" onClick={() => changeMonth(-1)} className="btn-secondary h-8 w-8 p-0">
                －
              </button>
            </Tooltip>
            <p id={titleId} aria-live="polite" className="flex-1 text-center font-medium">
              {view.y}年{view.m + 1}月
            </p>
            <Tooltip text={HINT.nextMonth}>
              <button type="button" aria-label="翌月" onClick={() => changeMonth(1)} className="btn-secondary h-8 w-8 p-0">
                ＋
              </button>
            </Tooltip>
            <Tooltip text={HINT.closeCalendar} align="end">
              <button type="button" aria-label="閉じる" onClick={() => close(true)} className="ml-1 h-8 w-8 rounded text-slate-500 hover:bg-slate-100">
                ×
              </button>
            </Tooltip>
          </div>

          <div ref={gridRef} className="mt-2 grid grid-cols-7 gap-1 text-center text-sm">
            {WEEK.map((w, i) => (
              <span key={w} aria-hidden="true" className={`py-1 text-xs ${i === 0 ? "text-red-700" : i === 6 ? "text-blue-700" : "text-slate-500"}`}>
                {w}
              </span>
            ))}
            {cells.map((key, i) =>
              key ? (
                <button
                  key={key}
                  type="button"
                  data-day={key}
                  tabIndex={key === focused ? 0 : -1}
                  aria-label={`${view.y}年${view.m + 1}月${Number(key.slice(8))}日`}
                  aria-pressed={key === value}
                  aria-current={key === today ? "date" : undefined}
                  onClick={() => pick(key)}
                  onKeyDown={onGridKey}
                  className={`h-8 rounded ${
                    key === value
                      ? "bg-indigo-600 font-bold text-white"
                      : key === today
                        ? "border border-indigo-400 text-indigo-800 hover:bg-indigo-50"
                        : "hover:bg-slate-100"
                  }`}
                >
                  {Number(key.slice(8))}
                </button>
              ) : (
                <span key={`blank-${i}`} />
              ),
            )}
          </div>

          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={() => {
                setView(ymOf(today));
                setFocused(today);
              }}
              className="text-sm text-indigo-700 underline-offset-2 hover:underline"
            >
              今日
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
