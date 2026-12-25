import { type ReactNode, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";
import { Tooltip } from "./Tooltip";

/**
 * 書く欄を開く形にする部品(画面設計 4章「書く欄」)。最初は閉じておき、ボタンで開く。
 * 開いたら最初の入力欄を選んだ状態にし、閉じたら開くボタンにフォーカスを戻す。
 * 「キャンセル」は、書きかけがなければすぐ閉じ、あれば確かめてから閉じる(S-13)
 */
export function ComposeToggle({
  openLabel,
  hint,
  dirty,
  onDiscard,
  children,
}: {
  /** 閉じているときに出すボタンの名前 */
  openLabel: string;
  /** 開くボタンの説明(画面設計 4.1)。付けると、右ぞろえの小さいボタンにする */
  hint?: string;
  /** 書きかけがあるか(react-hook-form の formState.isDirty) */
  dirty: boolean;
  /** 閉じるときに入力を消す(react-hook-form の reset) */
  onDiscard: () => void;
  /** 欄の中身。cancelButton を「送る」の左に置き、送れたら close() を呼ぶ */
  children: (c: { cancelButton: ReactNode; close: () => void }) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (open) {
      opened.current = true;
      areaRef.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
    } else if (opened.current) {
      openButtonRef.current?.focus();
    }
  }, [open]);

  const close = () => {
    onDiscard();
    setOpen(false);
  };

  if (!open) {
    const openButton = (
      <button ref={openButtonRef} type="button" onClick={() => setOpen(true)} className={hint ? "btn-secondary py-1 text-sm" : "btn-secondary"}>
        {openLabel}
      </button>
    );
    return hint ? (
      <Tooltip text={hint} align="end">
        {openButton}
      </Tooltip>
    ) : (
      openButton
    );
  }

  const cancelButton = (
    <button type="button" onClick={() => (dirty ? setConfirming(true) : close())} className="btn-secondary">
      キャンセル
    </button>
  );

  return (
    <div ref={areaRef} className="w-full">
      {children({ cancelButton, close })}
      {confirming && (
        <ConfirmDialog title="書きかけの確認" confirmLabel="閉じる" onClose={() => setConfirming(false)} onConfirm={close}>
          入力した内容は消えます。閉じますか？
        </ConfirmDialog>
      )}
    </div>
  );
}
