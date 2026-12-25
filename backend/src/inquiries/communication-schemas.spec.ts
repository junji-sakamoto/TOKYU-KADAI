// やり取りの入力の決まり（docs/テスト設計/02_サービス.md 段階8 CMS-06〜08、docs/機能定義書/08_やり取り.md 4章）。
// 画面の src/schemas/communication.test.ts と、境目と文言をそろえる
import { describe, expect, it } from "vitest";
import { announcementSchema } from "../announcements/announcements.schemas.js";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { feedbackSchema } from "../feedback/feedback.schemas.js";
import { answerSchema, questionSchema } from "../questions/questions.schemas.js";
import { inquirySchema, replySchema, statusSchema } from "./inquiries.schemas.js";

function fieldsOf(run: () => unknown): Record<string, string[]> | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    if (error instanceof ApiError) return error.fields;
    throw error;
  }
}

describe("文字数の境目", () => {
  const inquiry = { category: "BUG", subject: "題", body: "本文" };
  // CMS-06
  it.each([
    ["質問", (v: string) => parseBody(questionSchema, { body: v }), "body", 500, "質問を入力してください", "質問は500文字以内で入力してください"],
    ["答え", (v: string) => parseBody(answerSchema, { answer: v }), "answer", 1000, "答えを入力してください", "答えは1000文字以内で入力してください"],
    ["題", (v: string) => parseBody(announcementSchema, { title: v, body: "b" }), "title", 100, "題を入力してください", "題は100文字以内で入力してください"],
    ["本文", (v: string) => parseBody(inquirySchema, { ...inquiry, body: v }), "body", 2000, "本文を入力してください", "本文は2000文字以内にしてください（今は2001文字）"],
    ["返信", (v: string) => parseBody(replySchema, { body: v }), "body", 2000, "返信を入力してください", "返信は2000文字以内にしてください（今は2001文字）"],
  ])("%s", (_label, run, field, max, empty, tooLong) => {
    expect(run(` 　\n${"あ".repeat(max)}\n `)).toMatchObject({ [field]: "あ".repeat(max) });
    expect(fieldsOf(() => run("あ".repeat(max + 1)))).toEqual({ [field]: [tooLong] });
    expect(fieldsOf(() => run(" 　\n"))).toEqual({ [field]: [empty] });
  });

  // データベースの VARCHAR はコードポイントで数えるので、組み合わせた絵文字は、入りきらなければ 500 ではなく 400 にする
  it("組み合わせた絵文字で、列に入りきらない長さも断る", () => {
    expect(fieldsOf(() => parseBody(questionSchema, { body: "👨‍👩‍👧‍👦".repeat(72) }))).toHaveProperty("body");
  });
});

describe("選ぶ項目", () => {
  // CMS-07
  it("問い合わせの種類と状態は、決まった値だけ", () => {
    expect(fieldsOf(() => parseBody(inquirySchema, { category: "SPAM", subject: "a", body: "b" }))).toEqual({ category: ["種類を選んでください"] });
    expect(fieldsOf(() => parseBody(statusSchema, { status: "DONE" }))).toEqual({ status: ["状態を選んでください"] });
  });

  // CMS-08
  it.each([0, 6, 3.5, "3", null, undefined])("星が %s なら断る", (rating) => {
    expect(fieldsOf(() => parseBody(feedbackSchema, { rating, comment: "" }))).toEqual({ rating: ["星を選んでください"] });
  });

  it("星 1 と 5 は受け付け、感想は空なら null。500文字まで", () => {
    expect(parseBody(feedbackSchema, { rating: 1, comment: " " })).toEqual({ rating: 1, comment: null });
    expect(parseBody(feedbackSchema, { rating: 5, comment: "あ".repeat(500) }).comment).toHaveLength(500);
    expect(fieldsOf(() => parseBody(feedbackSchema, { rating: 5, comment: "あ".repeat(501) }))).toEqual({
      comment: ["感想は500文字以内にしてください（今は501文字）"],
    });
  });
});
