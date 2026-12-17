import { errorMessage } from "../api/types";

/** 読み込み中の仮の表示と、読み込めなかったときの表示(RaiseChat から流用。画面設計 4章) */
export function QueryPending({
  query,
  label = "読み込めませんでした",
}: {
  query: { error: unknown; refetch: () => unknown };
  label?: string;
}) {
  if (query.error) {
    return (
      <div className="p-4 text-sm">
        <p role="alert" className="text-red-700">
          {label}（{errorMessage(query.error)}）
        </p>
        <button type="button" onClick={() => void query.refetch()} className="btn-secondary mt-2">
          再読み込み
        </button>
      </div>
    );
  }
  return (
    <output aria-label="読み込み中" className="block space-y-3 p-4">
      <span className="block text-sm text-slate-500">読み込み中…</span>
      <span className="block h-4 w-3/4 animate-pulse rounded bg-slate-200" />
      <span className="block h-4 w-1/2 animate-pulse rounded bg-slate-200" />
    </output>
  );
}
