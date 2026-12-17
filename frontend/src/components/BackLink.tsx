import { useNavigate } from "react-router";

/** 「← 戻る」。ひとつ前の画面がないとき(URL を直接開いたとき)は S-3 へ(画面設計 4章) */
export function BackLink() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"))}
      className="rounded px-1 text-sm text-slate-600 hover:text-slate-900 hover:underline"
    >
      ← 戻る
    </button>
  );
}
