// メールの件名と本文（docs/テスト設計/02_サービス.md 段階6 ML、docs/機能定義書/06_通知.md 4.3）
import { describe, expect, it } from "vitest";
import { mailContent } from "./mail-content.js";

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
});
