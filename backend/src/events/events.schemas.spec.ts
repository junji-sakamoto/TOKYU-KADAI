// イベントの入力（docs/テスト設計/02_サービス.md 段階2 EI、docs/機能一覧.md 3.2）。
// 画面の frontend/src/schemas/event.ts と、境目と文言をそろえる
import { describe, expect, it } from "vitest";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { checkWhole, createEventSchema, normalizeTag, updateEventSchema } from "./events.schemas.js";

const valid = {
  title: "React 入門ハンズオン",
  description: "はじめて React を触る人向けの勉強会です。",
  categoryId: 1,
  tags: ["react", "初心者"],
  startsAt: "2027-01-10T01:00:00.000Z",
  endsAt: "2027-01-10T03:00:00.000Z",
  deadlineAt: null,
  format: "VENUE",
  venue: "渋谷〇〇ビル 5F",
  onlineUrl: null,
  capacity: 30,
  publish: true,
};

/** 項目ごとの決まりと、項目をまたぐ決まりを通す。だめなら項目ごとの文言を返す */
function check(body: Record<string, unknown>): Record<string, string[]> | "ok" {
  try {
    const { publish: _publish, ...fields } = parseBody(createEventSchema, body);
    checkWhole(fields);
    return "ok";
  } catch (error) {
    if (error instanceof ApiError && error.fields) return error.fields;
    throw error;
  }
}

describe("項目ごとの決まり", () => {
  it("正しい入力は通る", () => {
    expect(check(valid)).toBe("ok");
  });

  // EI-01
  it.each([
    ["タイトル 100文字", { title: "あ".repeat(100) }],
    ["タイトル 前後の空白を除いて 100文字", { title: `  ${"あ".repeat(100)}　` }],
    ["説明 5000文字", { description: "あ".repeat(5000) }],
    ["会場 200文字", { venue: "あ".repeat(200) }],
  ])("境目の内側：%s は通る", (_label, overrides) => {
    expect(check({ ...valid, ...overrides })).toBe("ok");
  });

  it.each([
    ["タイトル 空", { title: "   " }, "title", "タイトルを入力してください"],
    ["タイトル 101文字", { title: "あ".repeat(101) }, "title", "タイトルは100文字以内で入力してください"],
    ["説明 空", { description: "" }, "description", "説明を入力してください"],
    ["説明 5001文字", { description: "あ".repeat(5001) }, "description", "説明は5000文字以内にしてください"],
    ["会場 201文字", { venue: "あ".repeat(201) }, "venue", "会場は200文字以内で入力してください"],
  ])("境目の外側：%s", (_label, overrides, field, message) => {
    expect(check({ ...valid, ...overrides })).toEqual({ [field]: [message] });
  });

  // EI-02
  it.each([
    [1, "ok"],
    [1000, "ok"],
    [0, "ng"],
    [1001, "ng"],
    [1.5, "ng"],
    ["10", "ng"],
  ])("定員 %s", (capacity, expected) => {
    expect(check({ ...valid, capacity })).toEqual(
      expected === "ok" ? "ok" : { capacity: ["定員は1〜1000の数で入力してください"] },
    );
  });

  // EI-04
  it.each([
    ["2027-01-10T10:00", "開始の日時の形式が正しくありません"],
    ["2027-01-10T10:00:00+09:00", "開始の日時の形式が正しくありません"],
    ["abc", "開始の日時の形式が正しくありません"],
    ["2027-02-30T01:00:00.000Z", "開始の日時の形式が正しくありません"],
    ["", "開始の日時を入力してください"],
  ])("日時の形：%s はだめ", (startsAt, message) => {
    expect(check({ ...valid, startsAt })).toMatchObject({ startsAt: [message] });
  });
});

describe("項目をまたぐ決まり", () => {
  // EI-03
  it.each([
    ["終了＝開始", { endsAt: "2027-01-10T01:00:00.000Z" }, { endsAt: ["終了の日時は、開始より後にしてください"] }],
    ["7日ちょうど", { endsAt: "2027-01-17T01:00:00.000Z" }, "ok"],
    ["7日と1分", { endsAt: "2027-01-17T01:01:00.000Z" }, { endsAt: ["開催の期間は7日以内にしてください"] }],
    ["締め切り＝開始", { deadlineAt: "2027-01-10T01:00:00.000Z" }, "ok"],
    ["締め切りが開始の1分後", { deadlineAt: "2027-01-10T01:01:00.000Z" }, { deadlineAt: ["締め切りは、開始の日時より前にしてください"] }],
  ])("%s", (_label, overrides, expected) => {
    expect(check({ ...valid, ...overrides })).toEqual(expected);
  });

  // EI-05
  it.each([
    ["会場の形で会場が空", { venue: "  " }, { venue: ["会場を入力してください"] }],
    ["オンラインの形で URL が空", { format: "ONLINE", venue: null, onlineUrl: "" }, { onlineUrl: ["参加用の URL を入力してください"] }],
    ["http://", { format: "ONLINE", onlineUrl: "http://example.com/meet" }, { onlineUrl: ["URL は https:// で始まる形で入力してください"] }],
    ["https:// だけ", { format: "ONLINE", onlineUrl: "https://" }, { onlineUrl: ["URL は https:// で始まる形で入力してください"] }],
    ["javascript:", { format: "ONLINE", onlineUrl: "javascript:alert(1)" }, { onlineUrl: ["URL は https:// で始まる形で入力してください"] }],
    ["https://", { format: "ONLINE", onlineUrl: "https://meet.example.com/abc" }, "ok"],
  ])("%s", (_label, overrides, expected) => {
    expect(check({ ...valid, ...overrides })).toEqual(expected);
  });

  // EI-06
  it("使わない側の会場・URL は空にし、締め切りが空なら開始の日時にする", () => {
    const { publish: _publish, ...venueFields } = parseBody(createEventSchema, { ...valid, onlineUrl: "https://meet.example.com/x" });
    expect(checkWhole(venueFields)).toMatchObject({ onlineUrl: null, venue: "渋谷〇〇ビル 5F", deadlineAt: venueFields.startsAt });
    const { publish: _p, ...onlineFields } = parseBody(createEventSchema, {
      ...valid,
      format: "ONLINE",
      onlineUrl: "https://meet.example.com/x",
    });
    expect(checkWhole(onlineFields)).toMatchObject({ venue: null, onlineUrl: "https://meet.example.com/x" });
  });
});

describe("タグ", () => {
  // EI-07
  it("NFKC と小文字で同じ形にする", () => {
    expect(["React", "ＲＥＡＣＴ", " react "].map(normalizeTag)).toEqual(["react", "react", "react"]);
  });

  it.each([
    ["5つ", ["a", "b", "c", "d", "e"], "ok"],
    ["20文字", ["あ".repeat(20)], "ok"],
    ["6つ", ["a", "b", "c", "d", "e", "f"], "タグは5つまでです"],
    ["21文字", ["あ".repeat(21)], "タグは20文字以内で入力してください"],
    ["空白", ["react js"], "タグに空白と # は使えません"],
    ["#", ["#react"], "タグに空白と # は使えません"],
    ["React と react", ["React", "react"], "同じタグがすでにあります"],
    ["空", [""], "タグを入力してください"],
  ])("%s", (_label, tags, expected) => {
    expect(check({ ...valid, tags })).toEqual(expected === "ok" ? "ok" : { tags: [expected] });
  });

  it("送らなければタグなし", () => {
    const { tags: _tags, ...rest } = valid;
    expect(parseBody(createEventSchema, rest).tags).toEqual([]);
  });
});

describe("直すとき", () => {
  // EI-08
  it("送った項目だけの入力になる", () => {
    expect(parseBody(updateEventSchema, { capacity: 20 })).toEqual({ capacity: 20 });
  });

  it("送った項目は、作るときと同じ決まりで確かめる", () => {
    expect(() => parseBody(updateEventSchema, { capacity: 0 })).toThrow(ApiError);
  });

  it("締め切りを空（null）にして送れる", () => {
    expect(parseBody(updateEventSchema, { deadlineAt: null })).toEqual({ deadlineAt: null });
  });
});
