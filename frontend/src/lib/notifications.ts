import type { NotificationItem } from "../api/types";

/** 通知を押したときに開く場所(画面設計 10章) */
export function notificationLink(n: NotificationItem): string {
  if (n.inquiry) return `/inquiries/${n.inquiry.id}`;
  const base = `/events/${n.event?.id ?? ""}`;
  if (n.type === "QUESTION_POSTED" || n.type === "QUESTION_ANSWERED") return `${base}#questions`;
  if (n.type === "ANNOUNCEMENT") return `${base}#announcements`;
  return base;
}

export const UNREAD_KEY = ["notifications", "unread"] as const;

/** 通知の文は、種類とタイトルから画面で組み立てる(画面設計 10章、データ設計 2.9) */
export function notificationText(n: NotificationItem): string {
  if (n.type === "INQUIRY_REPLIED") return `問い合わせ『${n.inquiry?.subject ?? ""}』に運営から返信が届きました`;
  const t = `『${n.event?.title ?? ""}』`;
  switch (n.type) {
    case "REGISTRATION_CONFIRMED":
      return `${t}の参加が確定しました`;
    case "NEW_REGISTRATION":
      return `${n.actor?.displayName ?? "参加者"}さんが${t}に申し込みました`;
    case "REGISTRATION_CANCELED":
      return `${n.actor?.displayName ?? "参加者"}さんが${t}の申し込みをキャンセルしました`;
    case "EVENT_CANCELED":
      return `${t}は中止になりました`;
    case "EVENT_UPDATED":
      return `${t}の日時・会場が変わりました`;
    case "REMINDER":
      return `明日は${t}の日です`;
    case "QUESTION_POSTED":
      return `${n.actor?.displayName ?? "参加者"}さんが${t}に質問しました`;
    case "QUESTION_ANSWERED":
      return `${t}の質問に主催者が答えました`;
    case "ANNOUNCEMENT":
      return `${t}の主催者からお知らせが届きました`;
  }
}
