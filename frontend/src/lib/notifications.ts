import type { NotificationItem } from "../api/types";

export const UNREAD_KEY = ["notifications", "unread"] as const;

/** 通知の文は、種類とタイトルから画面で組み立てる(画面設計 10章、データ設計 2.9) */
export function notificationText(n: NotificationItem): string {
  const t = `『${n.event.title}』`;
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
  }
}
