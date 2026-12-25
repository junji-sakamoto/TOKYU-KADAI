import type { EventItem } from "../api/types";

/** 「お知らせを送る」を押せない理由(画面設計 16.1)。送れるなら null。送れるかはサーバーが決める(canAnnounce) */
export function announceBlockedReason(event: EventItem): string | null {
  if (event.status === "DRAFT") return "まだ公開していません";
  if (!event.canAnnounce) return "終わったか中止のイベントです";
  return event.registeredCount === 0 ? "申し込み中の人がいません" : null;
}
