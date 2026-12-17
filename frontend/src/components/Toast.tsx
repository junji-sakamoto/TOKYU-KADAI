import { type ReactNode, useCallback, useState } from "react";
import { type ShowToast, ToastContext, type ToastKind } from "./toast-context";

type Toast = { id: number; text: string; kind: ToastKind };

/** エラーや、保存できたことを、画面の下に数秒だけ出す(画面設計 4章「お知らせ」) */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback<ShowToast>((text, kind = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {/* 読み上げソフトにも伝える */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((t) => (
          <p
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={`pointer-events-auto max-w-md rounded-md px-4 py-3 text-sm text-white shadow-lg ${
              t.kind === "error" ? "bg-red-700" : "bg-slate-800"
            }`}
          >
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}
