import { useNavigate } from "react-router";

/**
 * ひとつ前の画面に戻る。ひとつ前がないとき(URL を直接開いたとき)は S-3 へ(画面設計 4章)。
 * 「← 戻る」と、書く画面の「キャンセル」で使う
 */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return () => void (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"));
}
