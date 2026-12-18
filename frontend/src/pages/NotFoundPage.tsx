import { Link } from "react-router";
import { BackLink } from "../components/BackLink";

/** S-14 見つかりません。ないイベント、ほかの人の下書き、ない URL */
export function NotFoundPage({ what = "ページ" }: { what?: string }) {
  return (
    <main>
      <title>見つかりません | イベント予約管理</title>
      <BackLink />
      <div className="py-16 text-center">
        <h1 className="text-2xl font-bold">{what}が見つかりません</h1>
        <p className="mt-2 text-slate-600">URL が正しいか、確かめてください。</p>
        <Link to="/" className="btn-primary mt-6">
          イベントを探す
        </Link>
      </div>
    </main>
  );
}
