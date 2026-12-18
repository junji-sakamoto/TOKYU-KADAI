// 通知の文と、押したときの移り先(画面設計 10章、機能定義書 06 7章)
import { describe, expect, it } from "vitest";
import type { NotificationItem } from "../api/types";
import { notificationLink, notificationText } from "./notifications";

const base: NotificationItem = {
  id: "1",
  type: "QUESTION_POSTED",
  event: { id: "12", title: "React 入門" },
  inquiry: null,
  actor: { id: "5", displayName: "鈴木一郎" },
  read: false,
  createdAt: "2027-01-02T00:00:00.000Z",
};

describe("やり取りの通知", () => {
  it("質問・答え・お知らせの文は、イベントのタイトルから組み立てる", () => {
    expect(notificationText(base)).toBe("鈴木一郎さんが『React 入門』に質問しました");
    expect(notificationText({ ...base, type: "QUESTION_ANSWERED", actor: null })).toBe("『React 入門』の質問に主催者が答えました");
    expect(notificationText({ ...base, type: "ANNOUNCEMENT", actor: null })).toBe("『React 入門』の主催者からお知らせが届きました");
  });

  it("問い合わせの返信は、イベントではなく問い合わせの題を使う", () => {
    const n = { ...base, type: "INQUIRY_REPLIED" as const, event: null, inquiry: { id: "7", subject: "表示が崩れる" }, actor: null };
    expect(notificationText(n)).toBe("問い合わせ『表示が崩れる』に運営から返信が届きました");
    expect(notificationLink(n)).toBe("/inquiries/7");
  });

  it("質問とお知らせの通知は、詳細のその欄へ移る", () => {
    expect(notificationLink(base)).toBe("/events/12#questions");
    expect(notificationLink({ ...base, type: "ANNOUNCEMENT" })).toBe("/events/12#announcements");
    expect(notificationLink({ ...base, type: "REMINDER" })).toBe("/events/12");
  });
});
