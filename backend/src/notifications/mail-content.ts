// メールの件名と本文（docs/機能定義書/06_通知.md 4.3）。文字だけのメールにする（HTML にしない）。
// 日時は日本時間で書く（データは UTC で持つ）
import { formatJstMinute } from "../common/jst.js";
import type { MailTarget } from "./notifications.repository.js";

/** メールを送る種類 */
export type MailType = "REGISTRATION_CONFIRMED" | "EVENT_CANCELED" | "EVENT_UPDATED" | "REMINDER";

export const MAIL_TYPES: ReadonlySet<string> = new Set<MailType>([
  "REGISTRATION_CONFIRMED",
  "EVENT_CANCELED",
  "EVENT_UPDATED",
  "REMINDER",
]);

export type MailContent = { subject: string; text: string };

const LEAD: Record<MailType, string> = {
  REGISTRATION_CONFIRMED: "イベントへの参加が確定しました。",
  EVENT_CANCELED: "申し込んでいたイベントが中止になりました。",
  EVENT_UPDATED: "申し込んでいるイベントの日時・会場が変わりました。新しい内容は次のとおりです。",
  REMINDER: "明日、申し込んでいるイベントが開催されます。",
};

/**
 * 件名と本文を作る。
 * @param title 通知を作ったときのタイトル（通知の行の event_title）
 * @param appUrl 詳細の URL の始まり（環境変数 APP_URL）
 */
export function mailContent(type: MailType, title: string, event: MailTarget["event"], appUrl: string): MailContent {
  const subjects: Record<MailType, string> = {
    REGISTRATION_CONFIRMED: `【参加確定】${title}`,
    EVENT_CANCELED: `【中止】${title}`,
    EVENT_UPDATED: `【変更】${title}の日時・会場が変わりました`,
    REMINDER: `【明日開催】${title}`,
  };
  const place = event.format === "VENUE" ? `会場：${event.venue ?? ""}` : `参加用の URL：${event.onlineUrl ?? ""}`;
  const lines = [
    LEAD[type],
    "",
    `イベント：${title}`,
    `日時：${formatJstMinute(event.startsAt)}〜${formatJstMinute(event.endsAt)}（日本時間）`,
    place,
    `詳細：${appUrl}/events/${String(event.id)}`,
    "",
    "このメールは、イベント予約管理から自動で送っています。",
  ];
  return { subject: subjects[type], text: lines.join("\n") };
}
