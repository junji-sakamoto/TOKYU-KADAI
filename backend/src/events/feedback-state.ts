// やり取りができる時期の決まり（docs/機能定義書/08_やり取り.md 4.1、4.2、4.4。観点表 02 CMS-01、CMS-02）
import type { EventStatus } from "../generated/prisma/client.js";

/** アンケート：送れる、送った、どちらでもない */
export type FeedbackState = "CAN_SEND" | "SENT" | null;

/** アンケートを送れる長さ。終了の日時から30日のあいだ */
const FEEDBACK_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

type Period = { status: EventStatus; endsAt: Date };

/** 質問、答え、お知らせを送れるか：公開中で、まだ終わっていない */
export function isAcceptingMessages(event: Period, now: Date): boolean {
  return event.status === "PUBLISHED" && event.endsAt.getTime() > now.getTime();
}

/** アンケートを受け付けているか：公開中のイベントが終わってから、30日のあいだ（ちょうど30日は含まない） */
export function isFeedbackOpen(event: Period, now: Date): boolean {
  const elapsed = now.getTime() - event.endsAt.getTime();
  return event.status === "PUBLISHED" && elapsed >= 0 && elapsed < FEEDBACK_PERIOD_MS;
}

/** 画面に出すアンケートの状態。申し込み中のままの人だけに出す（主催者には出さない） */
export function feedbackState(
  event: Period,
  viewer: { isOrganizer: boolean; isRegistered: boolean; sent: boolean },
  now: Date,
): FeedbackState {
  if (viewer.isOrganizer || !viewer.isRegistered) return null;
  if (viewer.sent) return "SENT";
  return isFeedbackOpen(event, now) ? "CAN_SEND" : null;
}
