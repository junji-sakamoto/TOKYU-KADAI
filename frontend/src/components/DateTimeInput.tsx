import { useState } from "react";

/** 15分ごとの時刻(00:00〜23:45 の96個) */
const TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, "0");
  const m = String((i % 4) * 15).padStart(2, "0");
  return `${h}:${m}`;
});

function split(value: string): { date: string; time: string } {
  const [date = "", time = ""] = value ? value.split("T") : [];
  return { date, time: time.slice(0, 5) };
}

/**
 * 日時の入力欄。日付(カレンダー。日を押すと閉じる)と、15分ごとの時刻の一覧に分ける(CR-006)。
 * 値は日本時間の "2027-01-10T10:00"。両方そろったときだけ値を渡し、片方だけなら "" を渡す
 */
export function DateTimeInput({
  value,
  onChange,
  onBlur,
  label,
  fieldProps,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** 時刻の一覧の読み上げ名(「○○の時刻」)に使う */
  label: string;
  /** FormField から渡る id と aria-*。日付の欄に付ける */
  fieldProps: { id: string; "aria-invalid": boolean; "aria-describedby"?: string };
}) {
  const [parts, setParts] = useState(() => split(value));
  // 外から値が変わったとき(終了の初期値を入れたときなど)は、その値に合わせる
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (value) setParts(split(value));
  }

  const change = (next: { date: string; time: string }) => {
    setParts(next);
    const combined = next.date && next.time ? `${next.date}T${next.time}` : "";
    setLastValue(combined);
    onChange(combined);
  };

  // 15分の刻みにない時刻(前に作ったイベント)も、選ばれたまま見せる
  const times = parts.time && !TIMES.includes(parts.time) ? [...TIMES, parts.time].sort() : TIMES;

  return (
    <div className="flex flex-wrap gap-2">
      <input
        {...fieldProps}
        type="date"
        max="9999-12-31"
        value={parts.date}
        onChange={(e) => change({ ...parts, date: e.target.value })}
        onBlur={onBlur}
        className="input min-w-36 flex-[3] basis-36"
      />
      <select
        aria-label={`${label}の時刻`}
        aria-invalid={fieldProps["aria-invalid"]}
        aria-describedby={fieldProps["aria-describedby"]}
        value={parts.time}
        onChange={(e) => change({ ...parts, time: e.target.value })}
        onBlur={onBlur}
        className="input min-w-24 flex-[2] basis-24"
      >
        <option value="">時刻</option>
        {times.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </div>
  );
}
