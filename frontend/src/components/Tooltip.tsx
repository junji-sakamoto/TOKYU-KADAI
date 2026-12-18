import { cloneElement, type FocusEvent, type ReactElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

type ChildProps = {
  "aria-describedby"?: string;
  className?: string;
  disabled?: boolean;
};

/**
 * ボタンの説明(ツールチップ。画面設計 4章「ボタンの説明」)。
 * マウスを当てたとき、キーボードで選んだときに出し、Esc、離れたとき、選ぶのをやめたときに消す。
 * 説明の文は、出ていないときもボタンの aria-describedby から読み上げソフトに伝わる。
 * 押せないボタンはマウスの動きを受け取らないので、外側の span で受け取る。
 * スマートフォン(指で触れたとき)には出さない。指で押して選んだときも出さない(キーボードで選んだときだけ)
 */
export function Tooltip({
  text,
  side = "top",
  align = "center",
  className = "",
  children,
}: {
  text: string;
  /** 吹き出しを出す側。画面の上の端にあるボタン(見出し)は bottom */
  side?: "top" | "bottom";
  /** 吹き出しのそろえ方。画面の右の端にあるボタンは end にして、はみ出さないようにする */
  align?: "center" | "start" | "end";
  /** 外側の span に足す class(ボタンを横幅いっぱいにするときの w-full など) */
  className?: string;
  children: ReactElement<ChildProps>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const tipRef = useRef<HTMLSpanElement>(null);
  // 指やマウスで押した時刻。押して選んだときは説明を出さない(スマートフォンでは押すと選んだ状態になるため)
  const pressedAt = useRef(0);
  // Esc で消したら、選ぶのをやめるか、マウスが離れるまで出し直さない
  const dismissed = useRef(false);
  const show = () => !dismissed.current && setOpen(true);
  const hide = () => {
    dismissed.current = false;
    setOpen(false);
  };

  // 画面の左右の端からはみ出すときは、端から 8px 内側に収まるようにずらす
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!open || !tip) return;
    tip.style.transform = "";
    const rect = tip.getBoundingClientRect();
    const gap = 8;
    const shift = rect.left < gap ? gap - rect.left : rect.right > window.innerWidth - gap ? window.innerWidth - gap - rect.right : 0;
    // 中央ぞろえのずらし(translate)とは別の transform で動かす
    tip.style.transform = shift ? `translateX(${shift}px)` : "";
  }, [open]);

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

  const own = children.props;
  const child = cloneElement(children, {
    "aria-describedby": [own["aria-describedby"], id].filter(Boolean).join(" "),
    // 押せないボタンでも、外側の span がマウスの動きを受け取れるようにする
    className: own.disabled ? `${own.className ?? ""} pointer-events-none` : own.className,
  });

  const position = [
    side === "top" ? "bottom-full mb-2" : "top-full mt-2",
    align === "center" ? "left-1/2 -translate-x-1/2" : align === "start" ? "left-0" : "right-0",
  ].join(" ");

  return (
    <span
      className={`relative inline-flex ${className}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={hide}
      onPointerDown={() => (pressedAt.current = Date.now())}
      onFocus={(e) => Date.now() - pressedAt.current > 1000 && keyboardFocus(e) && show()}
      onBlur={hide}
    >
      {child}
      <span
        ref={tipRef}
        id={id}
        role="tooltip"
        hidden={!open}
        className={`pointer-events-none absolute z-30 w-max max-w-[min(16rem,calc(100vw-2rem))] rounded bg-slate-900 px-2 py-1 text-left text-xs font-normal leading-relaxed whitespace-normal text-white shadow ${position}`}
      >
        {text}
      </span>
    </span>
  );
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
