import { type FocusEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

/** 吹き出しの見た目(画面設計 4章「ボタンの説明」)。置く場所は使う側で足す */
export const TIP_CLASS =
  "pointer-events-none absolute z-30 w-max max-w-[min(16rem,calc(100vw-2rem))] rounded bg-slate-900 px-2 py-1 text-left text-xs font-normal leading-relaxed whitespace-normal text-white shadow";

/**
 * ボタンの説明(ツールチップ)の、出す・消す・はみ出さないようにずらす動き。Tooltip と ToolbarTips で使う
 */
export function useTip() {
  const [open, setOpen] = useState(false);
  const tipRef: RefObject<HTMLSpanElement | null> = useRef(null);
  // 指やマウスで押した時刻。押して選んだときは説明を出さない(スマートフォンでは押すと選んだ状態になるため)
  const pressedAt = useRef(0);
  // Esc で消したら、選ぶのをやめるか、マウスが離れるまで出し直さない
  const dismissed = useRef(false);
  const show = () => !dismissed.current && setOpen(true);
  const hide = () => {
    dismissed.current = false;
    setOpen(false);
  };
  const onPointerDown = () => {
    pressedAt.current = Date.now();
  };
  /** キーボードで選んだときだけ true */
  const focusedByKeyboard = (e: FocusEvent) => Date.now() - pressedAt.current > 1000 && keyboardFocus(e);

  // 画面の左右の端からはみ出すときは、端から 8px 内側に収まるようにずらす。
  // 出すボタンや文が替わることがあるので、出ている間は描き直すたびに測り直す
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!open || !tip) return;
    tip.style.transform = "";
    const rect = tip.getBoundingClientRect();
    const gap = 8;
    const shift = rect.left < gap ? gap - rect.left : rect.right > window.innerWidth - gap ? window.innerWidth - gap - rect.right : 0;
    // 中央ぞろえのずらし(translate)とは別の transform で動かす
    tip.style.transform = shift ? `translateX(${shift}px)` : "";
  });

  // マウスを当てているときも、Esc で消せるようにする。
  // 途中の部品が Esc を止めても届くよう、window で先に受け取る(capture)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isEscape(e)) return;
      dismissed.current = true;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  return { open, tipRef, show, hide, onPointerDown, focusedByKeyboard };
}

/** キーボードで選んだときだけ true(指やマウスで押して選んだときは、ブラウザが :focus-visible にしない) */
function keyboardFocus(e: FocusEvent) {
  try {
    return e.target.matches(":focus-visible");
  } catch {
    return true; // :focus-visible がわからない古いブラウザでは、いつも出す
  }
}

function isEscape(e: { key: string }) {
  return e.key === "Escape" || e.key === "Esc";
}
