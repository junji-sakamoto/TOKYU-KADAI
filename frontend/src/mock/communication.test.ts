// 試作のダミーのサーバーが、機能定義書 08 の権限どおりに「断る」ことを確かめる。
// 観点の番号はテスト設計 2.3(CM-xx)。段階8で、本物のサーバーの窓口のテストに同じ観点を書く
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ErrorCode } from "../api/types";
import { server } from "./server";

// ダミーのデータの人(mock/seed.ts)。山田=主催者(イベント1)、佐藤=参加者、鈴木=イベント3の主催者、田中=運営者
const YAMADA = "1";
const SATO = "2";
const SUZUKI = "3";
const TANAKA = "4";

const as = (id: string | null) => server.demo.switchUser(id);

function rejects(fn: () => unknown, status: number, code: ErrorCode) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(status);
    expect((e as ApiError).code).toBe(code);
    return;
  }
  throw new Error(`断られなかった（期待：${status} ${code}）`);
}

beforeEach(() => {
  server.demo.reset();
  as(null);
});
afterEach(() => vi.useRealTimers());

describe("F-80 イベントへの質問", () => {
  it("CM-01 主催者は自分のイベントに質問できない", () => {
    as(YAMADA);
    rejects(() => server.askQuestion("1", "質問"), 403, "FORBIDDEN");
  });

  it("参加者は質問でき、主催者に通知が届く", () => {
    as(SATO);
    server.askQuestion("1", "駐車場はありますか？");
    as(YAMADA);
    expect(server.questions("1").some((q) => q.body === "駐車場はありますか？")).toBe(true);
    expect(server.notifications().items[0]).toMatchObject({ type: "QUESTION_POSTED", actor: { id: SATO } });
  });

  it("CM-02 主催者でない人は答えられない", () => {
    as(SATO);
    const q = server.questions("1").find((x) => x.answer === null)!;
    rejects(() => server.answerQuestion(q.id, "答え"), 403, "FORBIDDEN");
  });

  it("主催者が初めて答えると、質問した人に通知が届く。直しても二度は届かない", () => {
    as(YAMADA);
    const q = server.questions("1").find((x) => x.answer === null)!;
    server.answerQuestion(q.id, "あります");
    server.answerQuestion(q.id, "あります（直した）");
    as(q.author.id);
    expect(server.notifications().items.filter((n) => n.type === "QUESTION_ANSWERED")).toHaveLength(1);
  });

  it("CM-03 答えのついた質問は、質問した本人も消せない", () => {
    as(YAMADA);
    const q = server.questions("1").find((x) => x.answer === null)!;
    server.answerQuestion(q.id, "あります");
    as(q.author.id);
    rejects(() => server.deleteQuestion(q.id), 409, "QUESTION_ALREADY_ANSWERED");
  });

  it("答えの前なら本人が消せる", () => {
    as(YAMADA);
    const mine = server.questions("3").find((x) => x.author.id === YAMADA)!;
    expect(mine.canDelete).toBe(true);
    server.deleteQuestion(mine.id);
    expect(server.questions("3").some((x) => x.id === mine.id)).toBe(false);
  });

  it("CM-04 ほかの人の質問は消せない", () => {
    as(SATO);
    const q = server.questions("3")[0];
    rejects(() => server.deleteQuestion(q.id), 403, "FORBIDDEN");
  });

  it("CM-05 終わったイベントには質問できない", () => {
    as(SATO);
    rejects(() => server.askQuestion("26", "質問"), 409, "EVENT_NOT_OPEN");
  });
});

describe("F-81 主催者からのお知らせ", () => {
  it("CM-06 申し込んでいない人はお知らせを見られない", () => {
    as(SATO);
    rejects(() => server.announcements("3"), 403, "FORBIDDEN");
  });

  it("申し込み中の人は見られる", () => {
    as(YAMADA);
    expect(server.announcements("3")[0].title).toBe("当日の持ち物について");
  });

  it("CM-07 主催者でない人は送れない", () => {
    as(YAMADA);
    rejects(() => server.sendAnnouncement("3", { title: "t", body: "b" }), 403, "FORBIDDEN");
  });

  it("CM-08 申し込み中の人が0人なら送れない", () => {
    as(SUZUKI);
    const e = server.createEvent(
      {
        title: "新しい会", description: "説明", categoryId: 1, tags: [], format: "VENUE", venue: "渋谷", onlineUrl: null, capacity: 10,
        startsAt: new Date(Date.now() + 86_400_000).toISOString(), endsAt: new Date(Date.now() + 90_000_000).toISOString(), deadlineAt: null,
      },
      true,
    );
    rejects(() => server.sendAnnouncement(e.id, { title: "t", body: "b" }), 409, "NO_RECIPIENTS");
  });

  it("送ると、申し込み中の人全員に通知が届く", () => {
    as(SUZUKI);
    const n = server.sendAnnouncement("3", { title: "会場の変更", body: "5F に変わりました" });
    expect(n).toBe(server.recipientCount("3"));
    as(YAMADA);
    expect(server.notifications().items[0].type).toBe("ANNOUNCEMENT");
  });
});

describe("F-82 運営への問い合わせ", () => {
  it("CM-09 運営者でない人は運営者の窓口を呼べない", () => {
    as(YAMADA);
    rejects(() => server.operatorInquiries("OPEN"), 403, "FORBIDDEN");
    rejects(() => server.setInquiryStatus("1", "CLOSED"), 403, "FORBIDDEN");
  });

  it("運営者かどうかは、me の isOperator にも出る", () => {
    as(TANAKA);
    expect(server.me().isOperator).toBe(true);
    as(YAMADA);
    expect(server.me().isOperator).toBe(false);
  });

  it("CM-10 ほかの人の問い合わせは見えない(見つかりません)", () => {
    as(YAMADA);
    const mine = server.myInquiries().items[0];
    as(SATO);
    rejects(() => server.getInquiry(mine.id), 404, "NOT_FOUND");
    rejects(() => server.replyInquiry(mine.id, "返信"), 404, "NOT_FOUND");
  });

  it("運営者が返信すると、未対応は対応中になり、問い合わせた人に通知が届く", () => {
    as(SATO);
    const created = server.createInquiry({ category: "REQUEST", subject: "要望", body: "本文" });
    expect(created.status).toBe("OPEN");
    as(TANAKA);
    server.replyInquiry(created.id, "確認します");
    expect(server.getInquiry(created.id).status).toBe("IN_PROGRESS");
    as(SATO);
    const detail = server.getInquiry(created.id);
    // 運営者の名前は返さない
    expect(detail.replies[0]).toMatchObject({ fromOperator: true, author: null });
    expect(server.notifications().items[0]).toMatchObject({ type: "INQUIRY_REPLIED", event: null, inquiry: { id: created.id } });
  });

  it("CM-11 完了した問い合わせには、本人も運営者も返信できない", () => {
    as(YAMADA);
    const mine = server.myInquiries().items[0];
    as(TANAKA);
    server.setInquiryStatus(mine.id, "CLOSED");
    rejects(() => server.replyInquiry(mine.id, "返信"), 409, "INQUIRY_CLOSED");
    as(YAMADA);
    rejects(() => server.replyInquiry(mine.id, "返信"), 409, "INQUIRY_CLOSED");
  });
});

describe("F-83 参加後のアンケート", () => {
  it("参加した人は1回だけ送れる(CM-16 の1人分)", () => {
    as(YAMADA);
    expect(server.getEvent("27").feedback).toBe("CAN_SEND");
    server.sendFeedback("27", { rating: 5, comment: "" });
    expect(server.getEvent("27").feedback).toBe("SENT");
    rejects(() => server.sendFeedback("27", { rating: 4, comment: "" }), 409, "FEEDBACK_ALREADY_SENT");
  });

  it("CM-13 終わる前は送れない", () => {
    as(YAMADA);
    rejects(() => server.sendFeedback("3", { rating: 5, comment: "" }), 409, "FEEDBACK_NOT_OPEN");
  });

  it("CM-14 終了から30日ちょうどは送れず、1ミリ秒前は送れる(境目)", () => {
    as(YAMADA);
    const endsAt = Date.parse(server.getEvent("27").endsAt);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(endsAt + 30 * 86_400_000);
    rejects(() => server.sendFeedback("27", { rating: 5, comment: "" }), 409, "FEEDBACK_NOT_OPEN");
    vi.setSystemTime(endsAt + 30 * 86_400_000 - 1);
    server.sendFeedback("27", { rating: 5, comment: "" });
  });

  it("CM-15 申し込んでいなかった人と主催者は送れない", () => {
    as(SUZUKI);
    rejects(() => server.sendFeedback("27", { rating: 5, comment: "" }), 403, "FORBIDDEN");
    as(SATO);
    rejects(() => server.sendFeedback("27", { rating: 5, comment: "" }), 403, "FORBIDDEN");
  });

  it("CM-17 主催者に返す結果に、誰が書いたかが入らない", () => {
    as(YAMADA);
    const s = server.feedbackSummary("26");
    expect(s.count).toBeGreaterThan(0);
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/userId|displayName|author/);
    expect(s.average).toBe(Math.round((s.items.reduce((t, f) => t + f.rating, 0) / s.count) * 10) / 10);
  });

  it("CM-18 主催者でない人は結果を見られない", () => {
    as(SATO);
    rejects(() => server.feedbackSummary("26"), 403, "FORBIDDEN");
  });
});

describe("CM-19 ログインしていない人", () => {
  it("どの窓口も使えない", () => {
    rejects(() => server.questions("1"), 401, "AUTH_REQUIRED");
    rejects(() => server.announcements("1"), 401, "AUTH_REQUIRED");
    rejects(() => server.myInquiries(), 401, "AUTH_REQUIRED");
    rejects(() => server.operatorInquiries("OPEN"), 401, "AUTH_REQUIRED");
    rejects(() => server.sendFeedback("27", { rating: 5, comment: "" }), 401, "AUTH_REQUIRED");
  });
});
