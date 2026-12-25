import { type PointerEvent, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { TIP_CLASS, useTip } from "./use-tip";

/**
 * ほかの部品(FullCalendar)が描くボタンの説明。ボタンを Tooltip で囲めないときに使う(画面設計 4章「ボタンの説明」、CR-012)。
 * 出し方と見た目は Tooltip と同じ。中のどこにマウスがあるかを外側の div で受け取り、そのボタンの上に出す。
 * 押せないボタンはマウスの動きを受け取らないので、位置で見分ける(ボタンに pointer-events-none を付けておく)。
 * 読み上げソフトに伝えるため、ボタンの aria-describedby に `${id}-${名前}` を付けておく
 */
export function ToolbarTips({
  id,
  hints,
  buttonsRef,
  className = "",
  children,
}: {
  id: string;
  /** ボタンの名前と、説明の文 */
  hints: Record<string, string>;
  /** ボタンの名前と、画面の中のボタン */
  buttonsRef: RefObject<Map<string, HTMLElement>>;
  className?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const tip = useTip();
  const hovered = useRef<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);

  // 説明を出すボタンと同じ場所・大きさの枠を置き、その枠の上に吹き出しを出す
  const place = (name: string) => {
    const box = boxRef.current?.getBoundingClientRect();
    const rect = buttonsRef.current.get(name)?.getBoundingClientRect();
    const anchor = anchorRef.current;
    if (!box || !rect || !anchor) return;
    anchor.style.left = `${rect.left - box.left}px`;
    anchor.style.top = `${rect.top - box.top}px`;
    anchor.style.width = `${rect.width}px`;
    anchor.style.height = `${rect.height}px`;
  };
  // 押して月の名前の長さが変わると、ボタンの場所が動くことがあるので、描き直すたびに合わせる
  useLayoutEffect(() => {
    if (tip.open && active) place(active);
  });

  const find = (target: EventTarget, at?: { x: number; y: number }) => {
    for (const [name, button] of buttonsRef.current) if (button.contains(target as Node)) return name;
    if (!at) return null;
    for (const [name, button] of buttonsRef.current) {
      const r = button.getBoundingClientRect();
      if (r.width > 0 && at.x >= r.left && at.x < r.right && at.y >= r.top && at.y < r.bottom) return name;
    }
    return null;
  };
  const show = (name: string) => {
    place(name);
    setActive(name);
    tip.show();
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const name = find(e.target, { x: e.clientX, y: e.clientY });
    if (name === hovered.current) return;
    hovered.current = name;
    tip.hide();
    if (name) show(name);
  };

  return (
    <div
      ref={boxRef}
      className={`relative ${className}`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        hovered.current = null;
        tip.hide();
      }}
      onPointerDown={tip.onPointerDown}
      onFocus={(e) => {
        const name = find(e.target);
        if (name && tip.focusedByKeyboard(e)) show(name);
      }}
      onBlur={tip.hide}
    >
      {children}
      <span ref={anchorRef} className="pointer-events-none absolute">
        {Object.entries(hints).map(([name, text]) => (
          <span
            key={name}
            ref={name === active ? tip.tipRef : undefined}
            id={`${id}-${name}`}
            role="tooltip"
            hidden={!tip.open || name !== active}
            className={`${TIP_CLASS} bottom-full left-1/2 mb-2 -translate-x-1/2`}
          >
            {text}
          </span>
        ))}
      </span>
    </div>
  );
}
