// 受付の状態（docs/機能一覧.md 3.4。観点表 02 AV）。画面の frontend/src/lib/availability.ts と同じ決まり。
// 時刻はサーバーの時刻で判定する（画面の時刻は信じない。機能一覧 3.3）

export type Availability = "CANCELED" | "ENDED" | "ONGOING" | "CLOSED" | "FULL" | "FEW_LEFT" | "OPEN";

type Input = {
  status: "DRAFT" | "PUBLISHED" | "CANCELED";
  startsAt: Date;
  endsAt: Date;
  deadlineAt: Date;
  capacity: number;
  registeredCount: number;
};

/** 上から順に判定する。時刻がちょうどのときは「過ぎた」側にする */
export function computeAvailability(e: Input, now: Date): Availability {
  const t = now.getTime();
  if (e.status === "CANCELED") return "CANCELED";
  if (e.endsAt.getTime() <= t) return "ENDED";
  if (e.startsAt.getTime() <= t) return "ONGOING";
  if (e.deadlineAt.getTime() <= t) return "CLOSED";
  const remaining = e.capacity - e.registeredCount;
  if (remaining <= 0) return "FULL";
  // 残りの席が定員の2割以下（最低1席）
  if (remaining <= Math.max(1, Math.floor(e.capacity * 0.2))) return "FEW_LEFT";
  return "OPEN";
}
