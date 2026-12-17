/** URL に残すタブ(画面設計 8〜9章)。選んでいるタブに下線を出す */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm ${
            t.value === value ? "border-indigo-600 font-bold text-indigo-800" : "border-transparent text-slate-600"
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-xs">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
