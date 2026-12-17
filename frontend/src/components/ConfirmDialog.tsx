import { type ReactNode, useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

/**
 * S-13 確認ダイアログ。「やめる」を最初に選んだ状態にする(うっかり Enter で消さないため。画面設計 13章)
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown> | void;
  onClose: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => cancelRef.current?.focus(), []);

  return (
    <Modal title={title} onClose={onClose}>
      <div className="text-sm text-slate-700">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <button ref={cancelRef} type="button" onClick={onClose} className="btn-secondary">
          やめる
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            try {
              await onConfirm();
              onClose();
            } catch {
              setPending(false);
            }
          }}
          className={danger ? "btn-danger" : "btn-primary"}
        >
          {pending ? "送信中…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
