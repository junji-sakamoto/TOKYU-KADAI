// やり取りができる時期（docs/テスト設計/02_サービス.md 段階8 CMS-01、CMS-02、docs/機能定義書/08_やり取り.md 4.1、4.2、4.4）
import { describe, expect, it } from "vitest";
import { feedbackState, isAcceptingMessages, isFeedbackOpen } from "./feedback-state.js";

const END = new Date("2027-01-10T03:00:00.000Z");
const at = (ms: number) => new Date(END.getTime() + ms);
const DAYS_30 = 30 * 24 * 3_600_000;
const event = (status: "DRAFT" | "PUBLISHED" | "CANCELED" = "PUBLISHED") => ({ status, endsAt: END });

describe("質問とお知らせを送れる時期", () => {
  // CMS-01
  it.each([
    ["PUBLISHED", -1, true],
    ["PUBLISHED", 0, false],
    ["DRAFT", -1, false],
    ["CANCELED", -1, false],
  ] as const)("%s で、終了から %i ミリ秒なら %s", (status, ms, expected) => {
    expect(isAcceptingMessages(event(status), at(ms))).toBe(expected);
  });
});

describe("アンケートを送れる時期", () => {
  // CMS-02（CM-13、CM-14 の境目）
  it.each([
    ["PUBLISHED", -1, false],
    ["PUBLISHED", 0, true],
    ["PUBLISHED", DAYS_30 - 1, true],
    ["PUBLISHED", DAYS_30, false],
    ["CANCELED", 0, false],
    ["DRAFT", 0, false],
  ] as const)("%s で、終了から %i ミリ秒なら %s", (status, ms, expected) => {
    expect(isFeedbackOpen(event(status), at(ms))).toBe(expected);
  });

  // CMS-03
  it.each([
    ["参加した人", { isOrganizer: false, isRegistered: true, sent: false }, 0, "CAN_SEND"],
    ["まだ終わっていない", { isOrganizer: false, isRegistered: true, sent: false }, -1, null],
    ["送った（30日を過ぎても）", { isOrganizer: false, isRegistered: true, sent: true }, DAYS_30, "SENT"],
    ["申し込んでいない人", { isOrganizer: false, isRegistered: false, sent: false }, 0, null],
    ["主催者", { isOrganizer: true, isRegistered: false, sent: false }, 0, null],
  ] as const)("%s", (_label, viewer, ms, expected) => {
    expect(feedbackState(event(), viewer, at(ms))).toBe(expected);
  });
});
