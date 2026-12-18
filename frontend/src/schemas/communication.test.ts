// やり取りの入力の決まり(機能一覧 3.2、画面設計 14章)。境目のちょうどと1つ外を確かめる
import { describe, expect, it } from "vitest";
import { announcementSchema, answerSchema, feedbackSchema, inquirySchema, questionSchema, replySchema } from "./communication";

const first = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

describe("質問と答え", () => {
  it("質問は前後の空白を除いて 1〜500文字(境目)", () => {
    expect(first(questionSchema.safeParse({ body: "　\n " }))).toBe("質問を入力してください");
    expect(questionSchema.safeParse({ body: "あ".repeat(500) }).success).toBe(true);
    expect(first(questionSchema.safeParse({ body: "あ".repeat(501) }))).toBe("質問は500文字以内で入力してください");
    expect(questionSchema.parse({ body: "  電源はありますか？ " }).body).toBe("電源はありますか？");
  });

  it("絵文字も1文字と数える", () => {
    expect(questionSchema.safeParse({ body: "👨‍👩‍👧".repeat(500) }).success).toBe(true);
  });

  it("答えは 1〜1000文字(境目)", () => {
    expect(answerSchema.safeParse({ answer: "a".repeat(1000) }).success).toBe(true);
    expect(first(answerSchema.safeParse({ answer: "a".repeat(1001) }))).toBe("答えは1000文字以内で入力してください");
    expect(first(answerSchema.safeParse({ answer: "" }))).toBe("答えを入力してください");
  });
});

describe("お知らせ", () => {
  it("題は 1〜100文字、本文は 1〜2000文字(境目)", () => {
    const ok = { title: "持ち物", body: "ノートパソコン" };
    expect(announcementSchema.safeParse(ok).success).toBe(true);
    expect(announcementSchema.safeParse({ ...ok, title: "a".repeat(100) }).success).toBe(true);
    expect(first(announcementSchema.safeParse({ ...ok, title: "a".repeat(101) }))).toBe("題は100文字以内で入力してください");
    expect(announcementSchema.safeParse({ ...ok, body: "a".repeat(2000) }).success).toBe(true);
    expect(first(announcementSchema.safeParse({ ...ok, body: "a".repeat(2001) }))).toBe("本文は2000文字以内にしてください（今は2001文字）");
    expect(first(announcementSchema.safeParse({ ...ok, title: " " }))).toBe("題を入力してください");
  });
});

describe("問い合わせ", () => {
  const ok = { category: "BUG" as const, subject: "表示が崩れる", body: "スマートフォンで崩れます" };

  it("種類は BUG / REQUEST / OTHER のどれか", () => {
    expect(inquirySchema.safeParse(ok).success).toBe(true);
    expect(first(inquirySchema.safeParse({ ...ok, category: "" }))).toBe("種類を選んでください");
    expect(first(inquirySchema.safeParse({ ...ok, category: "ADMIN" }))).toBe("種類を選んでください");
  });

  it("返信は 1〜2000文字(境目)", () => {
    expect(replySchema.safeParse({ body: "a".repeat(2000) }).success).toBe(true);
    expect(first(replySchema.safeParse({ body: "a".repeat(2001) }))).toBe("返信は2000文字以内にしてください（今は2001文字）");
    expect(first(replySchema.safeParse({ body: "" }))).toBe("返信を入力してください");
  });
});

describe("アンケート", () => {
  it("星は 1〜5 の整数(境目)。選んでいないときは文言を出す", () => {
    const r = (rating: unknown) => feedbackSchema.safeParse({ rating, comment: "" });
    expect(first(r(""))).toBe("星を選んでください");
    expect(first(r("0"))).toBe("星を選んでください");
    expect(r("1").success).toBe(true);
    expect(r("5").success).toBe(true);
    expect(first(r("6"))).toBe("星を選んでください");
    expect(first(r("2.5"))).toBe("星を選んでください");
  });

  it("感想は空でもよく、500文字まで(境目)", () => {
    expect(feedbackSchema.safeParse({ rating: 3, comment: "" }).success).toBe(true);
    expect(feedbackSchema.safeParse({ rating: 3, comment: "a".repeat(500) }).success).toBe(true);
    expect(first(feedbackSchema.safeParse({ rating: 3, comment: "a".repeat(501) }))).toBe("感想は500文字以内にしてください（今は501文字）");
  });
});
