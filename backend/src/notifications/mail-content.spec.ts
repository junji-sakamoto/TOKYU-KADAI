// メールの件名と本文（docs/テスト設計/02_サービス.md 段階6 ML、docs/機能定義書/06_通知.md 4.3）
import { describe, expect, it } from "vitest";
import { announcementMail, mailContent } from "./mail-content.js";

const ONLINE = {
  id: 12n,
  title: "今のタイトル",
  // 日本時間の 1月10日 0:00〜2:30（UTC では前の日）
  startsAt: new Date("2027-01-09T15:00:00.000Z"),
  endsAt: new Date("2027-01-09T17:30:00.000Z"),
  format: "ONLINE" as const,
  venue: null,
  onlineUrl: "https://meet.example.com/room",
};

describe("メールの件名と本文", () => {
  // ML-01
  it.each([
    ["REGISTRATION_CONFIRMED", "【参加確定】React 入門"],
    ["EVENT_CANCELED", "【中止】React 入門"],
    ["EVENT_UPDATED", "【変更】React 入門の日時・会場が変わりました"],
    ["REMINDER", "【明日開催】React 入門"],
  ] as const)("%s の件名は「%s」", (type, subject) => {
    expect(mailContent(type, "React 入門", ONLINE, "http://localhost:5173").subject).toBe(subject);
  });

  // ML-02 日時は日本時間（UTC で持つ値の日付が変わる場合）
  it("本文の日時は日本時間で、参加用の URL と詳細の URL を書く", () => {
    const { text } = mailContent("REMINDER", "React 入門", ONLINE, "https://app.example.com");
    expect(text).toContain("日時：2027/01/10 00:00〜2027/01/10 02:30（日本時間）");
    expect(text).toContain("参加用の URL：https://meet.example.com/room");
    expect(text).toContain("詳細：https://app.example.com/events/12");
    // 通知を作ったときのタイトルを使う
    expect(text).toContain("イベント：React 入門");
    expect(text).not.toContain("<");
  });

  // ML-03
  it("会場のイベントは会場を書く", () => {
    const { text } = mailContent("EVENT_UPDATED", "React 入門", { ...ONLINE, format: "VENUE", venue: "渋谷の会議室", onlineUrl: null }, "http://x");
    expect(text).toContain("会場：渋谷の会議室");
    expect(text).not.toContain("参加用の URL");
  });

  // ML-04（機能定義書 08 4.2）
  it("お知らせのメールは、件名にイベントと題、本文にお知らせの本文と詳細の URL を書く", () => {
    const mail = announcementMail("React 入門", 12n, { title: "持ち物", body: "PC を\nお持ちください" }, "https://app.example.com");
    expect(mail.subject).toBe("【お知らせ】React 入門：持ち物");
    expect(mail.text).toContain("PC を\nお持ちください");
    expect(mail.text).toContain("詳細：https://app.example.com/events/12");
  });

  // ML-05 件名は1行（題に改行を入れて、メールの見出しを足されないように）
  it("題やタイトルに改行があっても、件名は1行にする", () => {
    expect(announcementMail("A", 1n, { title: "x\r\nBcc: a@example.com", body: "b" }, "http://x").subject).toBe(
      "【お知らせ】A：x Bcc: a@example.com",
    );
    expect(mailContent("REMINDER", "A\nB", ONLINE, "http://x").subject).toBe("【明日開催】A B");
  });
});
