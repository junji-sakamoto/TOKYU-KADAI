import { useGoBack } from "../lib/use-go-back";

/** 「← 戻る」。ひとつ前の画面がないとき(URL を直接開いたとき)は S-3 へ(画面設計 4章) */
export function BackLink() {
  const goBack = useGoBack();
  return (
    <button
      type="button"
      onClick={goBack}
      className="rounded px-1 text-sm text-slate-600 hover:text-slate-900 hover:underline"
    >
      ← 戻る
    </button>
  );
}
