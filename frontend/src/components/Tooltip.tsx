import { cloneElement, type ReactElement, useId } from "react";
import { TIP_CLASS, useTip } from "./use-tip";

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
  const { open, tipRef, show, hide, onPointerDown, focusedByKeyboard } = useTip();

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
      onPointerDown={onPointerDown}
      onFocus={(e) => focusedByKeyboard(e) && show()}
      onBlur={hide}
    >
      {child}
      <span
        ref={tipRef}
        id={id}
        role="tooltip"
        hidden={!open}
        className={`${TIP_CLASS} ${position}`}
      >
        {text}
      </span>
    </span>
  );
}
