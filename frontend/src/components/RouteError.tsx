/** 画面の表示中に思いがけないエラーが起きたら、真っ白にせず案内を出す(RaiseChat と同じ) */
export function RouteError() {
  return (
    <main className="px-6 py-16 text-center">
      <h1 className="text-xl font-bold">画面を表示できませんでした</h1>
      <p className="mt-2 text-slate-600">再読み込みしても直らないときは、時間をおいてお試しください。</p>
      <button type="button" onClick={() => window.location.assign("/")} className="btn-secondary mt-4">
        最初の画面へ
      </button>
    </main>
  );
}
