import { useRef } from "react";
import { useBlocker } from "react-router";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * 書きかけのまま画面を離れようとしたら確かめる(画面設計 4章「書きかけ」)。
 * 送ったあとの移動は止めないよう、送る直前に done() を呼ぶ
 */
export function useLeaveGuard(dirty: boolean) {
  const doneRef = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && !doneRef.current && currentLocation.pathname !== nextLocation.pathname,
  );
  const dialog =
    blocker.state === "blocked" ? (
      <ConfirmDialog
        title="書きかけの確認"
        confirmLabel="移る"
        onClose={() => blocker.reset()}
        onConfirm={() => {
          // 「移る」を選んだら、もう止めない。ひとつ前へ戻る移動(← 戻る、ブラウザの戻る)は、
          // 進めている途中で枠を閉じる reset() が呼ばれ、もう一度止められて「送信中…」のまま残っていた
          doneRef.current = true;
          blocker.proceed();
        }}
      >
        入力した内容は保存されません。移りますか？
      </ConfirmDialog>
    ) : null;
  return {
    dialog,
    done: () => {
      doneRef.current = true;
    },
  };
}
