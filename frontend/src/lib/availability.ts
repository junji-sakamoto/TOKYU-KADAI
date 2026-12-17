// 受付の状態(機能一覧 3.4)。本番ではサーバーが計算して返す。
// 試作ではダミーのデータから、この関数で同じように計算する
import type { Availability, EventStatus } from "../api/types";

type Input = {
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  deadlineAt: string;
  capacity: number;
  registeredCount: number;
};

/** 上から順に判定する */
export function computeAvailability(e: Input, now: Date): Availability {
  const t = now.getTime();
  if (e.status === "CANCELED") return "CANCELED";
  if (Date.parse(e.endsAt) <= t) return "ENDED";
  if (Date.parse(e.startsAt) <= t) return "ONGOING";
  if (Date.parse(e.deadlineAt) <= t) return "CLOSED";
  const remaining = e.capacity - e.registeredCount;
  if (remaining <= 0) return "FULL";
  // 残りの席が定員の2割以下(最低1席)
  if (remaining <= Math.max(1, Math.floor(e.capacity * 0.2))) return "FEW_LEFT";
  return "OPEN";
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  OPEN: "受付中",
  FEW_LEFT: "残りわずか",
  FULL: "満席",
  CLOSED: "締め切り",
  ONGOING: "開催中",
  ENDED: "終了",
  CANCELED: "中止",
};

/** 申し込めないときの理由(画面設計 6章) */
export const UNAVAILABLE_REASON: Partial<Record<Availability, string>> = {
  FULL: "満席のため申し込めません",
  CLOSED: "申込の締め切りを過ぎました",
  ONGOING: "開催中のため申し込めません",
  ENDED: "終了したイベントです",
  CANCELED: "中止になったイベントです",
};
