import { describe, expect, it } from "vitest";
import { profileSchema, signupSchema } from "./auth";
import { type EventFormValues, eventFormSchema, normalizeTag, tagError, toEventInput } from "./event";
import { countChars, trimAll } from "./text";

/** チェックに通らなかった欄と文言。画面と同じく、欄ごとに最初の文言 */
function issues(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  const out: Record<string, string> = {};
  for (const i of result.error?.issues ?? []) out[String(i.path[0])] ??= i.message;
  return out;
}

describe("文字数と空白", () => {
  it("全角・半角・絵文字を1文字と数える", () => {
    expect(countChars("abc")).toBe(3);
    expect(countChars("あいう")).toBe(3);
    expect(countChars("👨‍👩‍👧")).toBe(1);
  });

  it("前後の全角の空白も除く", () => {
    expect(trimAll("　 山田 \n")).toBe("山田");
  });
});

describe("新規登録", () => {
  const ok = { inviteCode: "CODE", email: "a@example.com", displayName: "山田", password: "abcd1234", passwordConfirm: "abcd1234" };

  it("正しい入力は通る(前後の空白は除く)", () => {
    const r = signupSchema.safeParse({ ...ok, email: " a@example.com ", displayName: "　山田　" });
    expect(r.success).toBe(true);
    expect(r.data?.email).toBe("a@example.com");
    expect(r.data?.displayName).toBe("山田");
  });

  // SC-01
  it("パスワードは8〜72文字(境目)", () => {
    const p = (password: string) => signupSchema.safeParse({ ...ok, password, passwordConfirm: password }).success;
    expect(p("abc1234")).toBe(false);
    expect(p("abcd1234")).toBe(true);
    expect(p(`a1${"x".repeat(70)}`)).toBe(true);
    expect(p(`a1${"x".repeat(71)}`)).toBe(false);
  });

  it("パスワードは英字と数字の両方が要り、全角は使えない", () => {
    const p = (password: string) => issues(signupSchema.safeParse({ ...ok, password, passwordConfirm: password })).password;
    expect(p("abcdefgh")).toBe("パスワードには英字と数字を両方含めてください");
    expect(p("12345678")).toBe("パスワードには英字と数字を両方含めてください");
    expect(p("ａｂｃｄ１２３４")).toBe("パスワードには半角の英数字と記号だけが使えます");
  });

  it("確認用のパスワードが違う", () => {
    expect(issues(signupSchema.safeParse({ ...ok, passwordConfirm: "abcd12345" })).passwordConfirm).toBe("パスワードが一致しません");
  });

  it("表示名は30文字まで、空白だけは不可", () => {
    expect(signupSchema.safeParse({ ...ok, displayName: "あ".repeat(30) }).success).toBe(true);
    expect(issues(signupSchema.safeParse({ ...ok, displayName: "あ".repeat(31) })).displayName).toBe("表示名は30文字以内で入力してください");
    expect(issues(signupSchema.safeParse({ ...ok, displayName: "　 " })).displayName).toBe("表示名を入力してください");
  });

  it("招待コードとメールアドレスが要る", () => {
    const r = issues(signupSchema.safeParse({ ...ok, inviteCode: " ", email: "not-mail" }));
    expect(r.inviteCode).toBe("招待コードを入力してください");
    expect(r.email).toBe("メールアドレスの形式が正しくありません");
  });

  // SC-01(サーバーの 03 窓口 AU-05 と同じ境目)
  it("メールアドレスは255文字まで", () => {
    expect(signupSchema.safeParse({ ...ok, email: `${"a".repeat(243)}@example.com` }).success).toBe(true);
    expect(issues(signupSchema.safeParse({ ...ok, email: `${"a".repeat(244)}@example.com` })).email).toBe(
      "メールアドレスは255文字以内で入力してください",
    );
  });

  // SC-02(サーバーの 03 窓口 PR-02 と同じ境目)
  it("自己紹介は200文字まで", () => {
    expect(profileSchema.safeParse({ displayName: "山田", bio: "あ".repeat(200) }).success).toBe(true);
    expect(profileSchema.safeParse({ displayName: "山田", bio: "あ".repeat(201) }).success).toBe(false);
  });
});

describe("タグ", () => {
  it("全角の英数字は半角に、大文字は小文字にする", () => {
    expect(normalizeTag(" ＲｅａｃｔＪＳ ")).toBe("reactjs");
  });

  it("5つまで、20文字まで、空白と # は不可、同じものは不可", () => {
    expect(tagError("a", ["1", "2", "3", "4", "5"])).toBe("タグは5つまでです");
    expect(tagError("あ".repeat(20), [])).toBeNull();
    expect(tagError("あ".repeat(21), [])).toBe("タグは20文字以内で入力してください");
    expect(tagError("a b", [])).toBe("タグに空白と # は使えません");
    expect(tagError("#a", [])).toBe("タグに空白と # は使えません");
    expect(tagError("REACT", ["react"])).toBe("同じタグがすでにあります");
  });
});

describe("イベントの入力", () => {
  // 日本時間 2027年1月10日 12:00
  const now = new Date("2027-01-10T03:00:00.000Z");
  const valid: EventFormValues = {
    title: "React 勉強会",
    categoryId: "1",
    tags: ["react"],
    startsAt: "2027-01-11T10:00",
    endsAt: "2027-01-11T12:00",
    deadlineAt: "",
    format: "VENUE",
    venue: "渋谷",
    onlineUrl: "",
    capacity: "20",
    description: "説明",
  };
  const check = (v: Partial<EventFormValues>, opts: { requireFutureStart?: boolean; registeredCount?: number } = {}) =>
    issues(eventFormSchema({ now, requireFutureStart: opts.requireFutureStart ?? true, registeredCount: opts.registeredCount }).safeParse({ ...valid, ...v }));

  it("正しい入力は通る", () => {
    expect(check({})).toEqual({});
  });

  it("開始は今より後(作るとき)。編集で、公開済みのときは問わない", () => {
    expect(check({ startsAt: "2027-01-10T12:00", endsAt: "2027-01-10T13:00" }).startsAt).toBe("開始の日時は、今より後にしてください");
    expect(check({ startsAt: "2027-01-10T12:01", endsAt: "2027-01-10T13:00" })).toEqual({});
    expect(check({ startsAt: "2027-01-10T11:00", endsAt: "2027-01-10T13:00" }, { requireFutureStart: false })).toEqual({});
  });

  it("終了は開始より後、期間は7日まで", () => {
    expect(check({ endsAt: "2027-01-11T10:00" }).endsAt).toBe("終了の日時は、開始より後にしてください");
    expect(check({ endsAt: "2027-01-18T10:00" })).toEqual({});
    expect(check({ endsAt: "2027-01-18T10:01" }).endsAt).toBe("開催の期間は7日以内にしてください");
  });

  it("日本時間の 0時をまたいでもよい", () => {
    expect(check({ startsAt: "2027-01-11T23:30", endsAt: "2027-01-12T00:30" })).toEqual({});
  });

  it("締め切りは開始まで(ちょうどは可)", () => {
    expect(check({ deadlineAt: "2027-01-11T10:00" })).toEqual({});
    expect(check({ deadlineAt: "2027-01-11T10:01" }).deadlineAt).toBe("締め切りは、開始の日時より前にしてください");
  });

  it("会場か、https の URL", () => {
    expect(check({ venue: "　" }).venue).toBe("会場を入力してください");
    expect(check({ format: "ONLINE", onlineUrl: "http://example.com" }).onlineUrl).toBe("URL は https:// で始まる形で入力してください");
    expect(check({ format: "ONLINE", onlineUrl: "https://example.com/meet" })).toEqual({});
  });

  it("定員は1〜1000、今の参加者数より少なくできない", () => {
    expect(check({ capacity: "0" }).capacity).toBe("定員は1〜1000の数で入力してください");
    expect(check({ capacity: "1" })).toEqual({});
    expect(check({ capacity: "1000" })).toEqual({});
    expect(check({ capacity: "1001" }).capacity).toBe("定員は1〜1000の数で入力してください");
    expect(check({ capacity: "1.5" }).capacity).toBe("定員は1〜1000の数で入力してください");
    expect(check({ capacity: "4" }, { registeredCount: 5 }).capacity).toBe("定員は、今の参加者数（5人）より少なくできません");
  });

  it("タイトルは100文字まで、説明は5000文字まで", () => {
    expect(check({ title: "あ".repeat(100) })).toEqual({});
    expect(check({ title: "あ".repeat(101) }).title).toBe("タイトルは100文字以内で入力してください");
    expect(check({ description: "あ".repeat(5001) }).description).toBe("説明は5000文字以内にしてください（今は5001文字）");
  });

  it("サーバーへ送る形にする(日時は UTC、使わない方の欄は null)", () => {
    expect(toEventInput({ ...valid, onlineUrl: "https://x.example" })).toEqual({
      title: "React 勉強会",
      description: "説明",
      categoryId: 1,
      tags: ["react"],
      startsAt: "2027-01-11T01:00:00.000Z",
      endsAt: "2027-01-11T03:00:00.000Z",
      deadlineAt: null,
      format: "VENUE",
      venue: "渋谷",
      onlineUrl: null,
      capacity: 20,
    });
  });
});
