// メールの件名と本文（docs/機能定義書/06_通知.md 4.3）。文字だけのメールにする（HTML にしない）。
// 日時は日本時間で書く（データは UTC で持つ）
import { formatJstMinute } from "../common/jst.js";
import type { MailTarget } from "./notifications.repository.js";

/** メールを送る種類 */
export type MailType = "REGISTRATION_CONFIRMED" | "EVENT_CANCELED" | "EVENT_UPDATED" | "REMINDER";

export const MAIL_TYPES: ReadonlySet<string> = new Set<MailType | "ANNOUNCEMENT">([
  "REGISTRATION_CONFIRMED",
  "EVENT_CANCELED",
  "EVENT_UPDATED",
  "REMINDER",
  "ANNOUNCEMENT",
]);

export type MailContent = { subject: string; text: string };

/** 主催者のお知らせの、題と本文 */
export type AnnouncementText = { title: string; body: string };

const FOOTER = "このメールは、イベント予約管理から自動で送っています。";

/** 件名は1行なので、題に改行が入っていたら空白にする */
const oneLine = (subject: string) => subject.replace(/[\r\n]+/g, " ");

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
    FOOTER,
  ];
  return { subject: oneLine(subjects[type]), text: lines.join("\n") };
}

/** 主催者のお知らせのメール（機能定義書 08 4.2）。件名にイベントと題、本文にお知らせの本文と詳細の URL を書く */
export function announcementMail(
  eventTitle: string,
  eventId: bigint,
  announcement: AnnouncementText,
  appUrl: string,
): MailContent {
  return {
    subject: oneLine(`【お知らせ】${eventTitle}：${announcement.title}`),
    text: [announcement.body, "", `イベント：${eventTitle}`, `詳細：${appUrl}/events/${String(eventId)}`, "", FOOTER].join("\n"),
  };
}
