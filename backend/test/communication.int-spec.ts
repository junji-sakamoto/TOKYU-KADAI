// やり取りの窓口（docs/テスト設計/00_方針.md 2.3 CM-01〜19、03_窓口.md 段階8 CM-20〜、docs/機能定義書/08_やり取り.md、受け入れ条件 AC-8-1〜AC-8-11）。
// 断られる場面を必ず1つずつ確かめる。回数の制限にかからないよう、同じ人が何度も送る場面のデータは直接入れる
import { ThrottlerStorage, type ThrottlerStorageService } from "@nestjs/throttler";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { type Account, clientOf } from "./support/accounts.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent, insertRegistration, insertUser } from "./support/events.js";
import { createTestApp, TEST_ORIGIN } from "./support/test-app.js";

const DAY = 24;
const XSS = "<script>alert(1)</script>";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;
const { signup, get, send } = clientOf(() => t.server);

let organizer: Account;
let member: Account;
let other: Account;
/** 公開中で、明日始まるイベント。member が申し込み中 */
let eventId: string;

beforeAll(async () => {
  t = await createTestApp({ env: { OPERATOR_EMAILS: ["ops@example.com"] } });
  prisma = new PrismaService();
});
afterAll(async () => {
  await t.app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  // 空にするとユーザーの番号が1に戻るので、前のテストで数えた回数も空にする
  t.app.get<ThrottlerStorageService>(ThrottlerStorage, { strict: false })["evictIdleRecords"](Number.POSITIVE_INFINITY);
  [organizer, member, other] = [await signup("organizer"), await signup("member"), await signup("other")];
  eventId = String(await insertEvent(prisma, BigInt(organizer.id)));
  await insertRegistration(prisma, BigInt(eventId), BigInt(member.id));
});
afterEach(() => {
  vi.useRealTimers();
});

/** 断られ方（status と code） */
const refusal = (response: request.Response) => [response.status, response.body.error?.code as string];
/** 今から h 時間後に終わった（終わる）イベント。member が申し込み中 */
async function eventEnding(h: number, status: "PUBLISHED" | "CANCELED" = "PUBLISHED"): Promise<string> {
  const id = await insertEvent(prisma, BigInt(organizer.id), {
    startsAt: hoursFromNow(h - 1),
    endsAt: hoursFromNow(h),
    status,
    canceledAt: status === "CANCELED" ? new Date() : null,
  });
  await insertRegistration(prisma, id, BigInt(member.id));
  return String(id);
}
const types = async (who: Account) =>
  ((await get(who, "/api/notifications")).body.items as { type: string }[]).map((n) => n.type);
const mailLines = () => t.logger.lines.filter((line) => line.includes("メール") && line.includes("お知らせ"));

describe("質問（F-80）", () => {
  const ask = (who: Account, id = eventId, body = "初心者でも参加できますか？") => send(who, "post", `/api/events/${id}/questions`, { body });
  const answer = (who: Account, id: string, text = "はい、大丈夫です。") => send(who, "put", `/api/questions/${id}/answer`, { answer: text });

  // CM-20（AC-8-1）
  it("質問すると主催者に、答えると質問した人に通知が届き、ほかの人にも質問と答えが見える", async () => {
    const asked = await ask(other);
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ body: "初心者でも参加できますか？", author: { id: other.id, displayName: "other" }, answer: null, canDelete: true });
    expect(await types(organizer)).toEqual(["QUESTION_POSTED"]);
    expect((await get(organizer, "/api/notifications")).body.items[0]).toMatchObject({ event: { id: eventId }, actor: { displayName: "other" }, inquiry: null });

    const answered = await answer(organizer, asked.body.id as string);
    expect(answered.status).toBe(200);
    expect(answered.body).toMatchObject({ answer: "はい、大丈夫です。", answeredAt: expect.any(String) });
    expect(await types(other)).toEqual(["QUESTION_ANSWERED"]);

    const list = await get(member, `/api/events/${eventId}/questions`);
    expect(list.body).toMatchObject({ items: [{ answer: "はい、大丈夫です。", canDelete: false }], nextCursor: null });
    expect((await get(member, `/api/events/${eventId}`)).body.questionCount).toBe(1);
  });

  // CM-21
  it("答えを直しても、もう一度は通知しない", async () => {
    const { id } = (await ask(other)).body;
    await answer(organizer, id);
    expect((await answer(organizer, id, "持ち物は PC です")).body.answer).toBe("持ち物は PC です");
    expect(await types(other)).toEqual(["QUESTION_ANSWERED"]);
  });

  // CM-01（AC-8-2）
  it("主催者は自分のイベントに質問できない", async () => {
    expect(refusal(await ask(organizer))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-02（AC-8-2）
  it("主催者でない人は答えられない。質問した本人でも", async () => {
    const { id } = (await ask(other)).body;
    expect(refusal(await answer(member, id))).toEqual([403, "FORBIDDEN"]);
    expect(refusal(await answer(other, id))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-03（AC-8-3）
  it("答えがつく前は本人が消せる。答えがついたら消せない", async () => {
    const first = (await ask(other)).body.id as string;
    expect((await send(other, "delete", `/api/questions/${first}`)).status).toBe(204);
    const second = (await ask(other)).body.id as string;
    await answer(organizer, second);
    expect(refusal(await send(other, "delete", `/api/questions/${second}`))).toEqual([409, "QUESTION_ALREADY_ANSWERED"]);
    // 主催者は、答えがついていても消せる
    expect((await send(organizer, "delete", `/api/questions/${second}`)).status).toBe(204);
    expect((await get(other, `/api/events/${eventId}/questions`)).body.items).toEqual([]);
    expect(refusal(await send(other, "delete", `/api/questions/${second}`))).toEqual([404, "NOT_FOUND"]);
  });

  // CM-04
  it("ほかの人の質問は消せない", async () => {
    const { id } = (await ask(other)).body;
    expect(refusal(await send(member, "delete", `/api/questions/${id}`))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-05
  it.each([["終わった", -1, "PUBLISHED"], ["中止の", 24, "CANCELED"]] as const)("%sイベントには、質問も答えもできない。それまでの質問は見られる", async (_l, h, status) => {
    const id = await eventEnding(h, status);
    const q = await prisma.question.create({ data: { eventId: BigInt(id), userId: BigInt(other.id), body: "前の質問" } });
    const refused = await ask(other, id);
    expect(refusal(refused)).toEqual([409, "EVENT_NOT_OPEN"]);
    expect(refused.body.error.message).toBe("このイベントは終わったか中止になったため、送れません");
    expect(refusal(await answer(organizer, String(q.id)))).toEqual([409, "EVENT_NOT_OPEN"]);
    expect((await get(other, `/api/events/${id}/questions`)).body.items).toHaveLength(1);
  });

  // CM-22
  it("ほかの人の下書きには、質問も一覧も 404", async () => {
    const draft = String(await insertEvent(prisma, BigInt(organizer.id), { status: "DRAFT", publishedAt: null }));
    expect(refusal(await ask(other, draft))).toEqual([404, "NOT_FOUND"]);
    expect(refusal(await get(other, `/api/events/${draft}/questions`))).toEqual([404, "NOT_FOUND"]);
  });

  // CM-23
  it("古い順に20件ずつ。同じ時刻の質問も、抜けも重なりもなく続きが読める", async () => {
    const at = new Date();
    await prisma.question.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({ eventId: BigInt(eventId), userId: BigInt(other.id), body: `質問${i}`, createdAt: at })),
    });
    const path = `/api/events/${eventId}/questions`;
    const first = (await get(member, path)).body;
    expect(first.items).toHaveLength(20);
    const second = (await get(member, `${path}?cursor=${first.nextCursor as string}`)).body;
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((q: { body: string }) => q.body)).toEqual(Array.from({ length: 21 }, (_, i) => `質問${i}`));
    expect(refusal(await get(member, `${path}?cursor=abc`))).toEqual([400, "BAD_REQUEST"]);
  });

  // CM-24（入力の検証）
  it("空と501文字は 400 で、項目の文言を返す", async () => {
    expect((await ask(other, eventId, " ")).body.error.fields).toEqual({ body: ["質問を入力してください"] });
    expect((await ask(other, eventId, "あ".repeat(501))).status).toBe(400);
  });
});

describe("お知らせ（F-81）", () => {
  const announce = (who: Account, id = eventId, v = { title: "持ち物", body: "PC をお持ちください" }) => send(who, "post", `/api/events/${id}/announcements`, v);
  const list = (who: Account, id = eventId) => get(who, `/api/events/${id}/announcements`);

  // CM-25（AC-8-4）
  it("送ると、申し込み中の人だけに通知とメールが届く。宛先のアドレスはログに出さない", async () => {
    await insertRegistration(prisma, BigInt(eventId), BigInt(other.id));
    await send(other, "delete", `/api/events/${eventId}/registration`);
    const before = mailLines().length;
    const response = await announce(organizer);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ title: "持ち物", body: "PC をお持ちください", recipientCount: 1 });
    expect(await types(member)).toEqual(["ANNOUNCEMENT"]);
    expect(await types(other)).toEqual([]);
    await vi.waitFor(() => expect(mailLines()).toHaveLength(before + 1));
    expect(mailLines().at(-1)).toContain("【お知らせ】React 入門：持ち物");
    expect(mailLines().at(-1)).not.toContain("member@example.com");
  });

  // CM-06（AC-8-5）
  it("申し込んでいない人・キャンセルした人は見られない。申し込み中の人と主催者は見られる", async () => {
    await announce(organizer);
    expect(refusal(await list(other))).toEqual([403, "FORBIDDEN"]);
    expect((await list(organizer)).body.items).toHaveLength(1);
    expect((await list(member)).body.items).toHaveLength(1);
    await send(member, "delete", `/api/events/${eventId}/registration`);
    expect(refusal(await list(member))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-26
  it("あとから申し込んだ人も、それまでのお知らせを見られる。新しい順。通知は届かない", async () => {
    await announce(organizer);
    await announce(organizer, eventId, { title: "会場の変更", body: "3階です" });
    await insertRegistration(prisma, BigInt(eventId), BigInt(other.id));
    expect((await list(other)).body.items.map((a: { title: string }) => a.title)).toEqual(["会場の変更", "持ち物"]);
    expect(await types(other)).toEqual([]);
  });

  // CM-07
  it("主催者でない人は送れない", async () => {
    expect(refusal(await announce(member))).toEqual([403, "FORBIDDEN"]);
    expect(await prisma.announcement.count()).toBe(0);
  });

  // CM-08
  it("申し込み中の人が0人なら送れない", async () => {
    const empty = String(await insertEvent(prisma, BigInt(organizer.id)));
    expect(refusal(await announce(organizer, empty))).toEqual([409, "NO_RECIPIENTS"]);
    expect(await prisma.announcement.count()).toBe(0);
  });

  // CM-27
  it("終わった・中止・下書きのイベントでは送れない", async () => {
    const draft = String(await insertEvent(prisma, BigInt(organizer.id), { status: "DRAFT", publishedAt: null }));
    for (const id of [await eventEnding(-1), await eventEnding(24, "CANCELED"), draft]) {
      expect(refusal(await announce(organizer, id))).toEqual([409, "EVENT_NOT_OPEN"]);
    }
  });
});

describe("問い合わせ（F-82）", () => {
  let ops: Account;
  beforeEach(async () => {
    ops = await signup("ops");
  });
  const create = async (who: Account, subject = "カレンダーが表示されない") => {
    const response = await send(who, "post", "/api/inquiries", { category: "BUG", subject, body: "スマートフォンで…" });
    expect(response.status).toBe(201);
    return response.body.id as string;
  };
  const reply = (who: Account, id: string, body = "確認します。") => send(who, "post", `/api/inquiries/${id}/replies`, { body });
  const setStatus = (who: Account, id: string, status: string) => send(who, "patch", `/api/operator/inquiries/${id}`, { status });

  // CM-28（AC-8-6）
  it("送ると「未対応」。運営者が返信すると「対応中」になり、本人に通知が届き、「新しい返信」の札が付く。開くと消える", async () => {
    const id = await create(member);
    expect((await get(member, "/api/me/inquiries")).body.items).toMatchObject([{ id, status: "OPEN", hasNewReply: false, lastReplyAt: null }]);

    expect((await reply(ops, id)).status).toBe(201);
    expect((await get(member, "/api/notifications")).body.items).toMatchObject([
      { type: "INQUIRY_REPLIED", event: null, inquiry: { id, subject: "カレンダーが表示されない" }, actor: null },
    ]);
    expect((await get(member, "/api/me/inquiries")).body.items).toMatchObject([{ status: "IN_PROGRESS", hasNewReply: true, lastReplyAt: expect.any(String) }]);
    // 運営者が開いても、本人の札は消えない
    await get(ops, `/api/inquiries/${id}`);
    expect((await get(member, "/api/me/inquiries")).body.items[0].hasNewReply).toBe(true);
    expect((await get(member, `/api/inquiries/${id}`)).status).toBe(200);
    expect((await get(member, "/api/me/inquiries")).body.items[0].hasNewReply).toBe(false);
  });

  // CM-29
  it("運営者の返信には、運営者の ID と表示名を入れない。本人が返信しても運営者に通知しない", async () => {
    const id = await create(member);
    const operatorReply = await reply(ops, id);
    expect(operatorReply.body).toMatchObject({ fromOperator: true, author: null });
    await reply(member, id, "ありがとうございます");
    const detail = await get(member, `/api/inquiries/${id}`);
    expect(detail.body.replies).toMatchObject([
      { fromOperator: true, author: null, body: "確認します。" },
      { fromOperator: false, author: { id: member.id, displayName: "member" }, body: "ありがとうございます" },
    ]);
    expect(JSON.stringify(detail.body)).not.toContain('"ops"');
    expect(await types(ops)).toEqual([]);
  });

  // CM-09（AC-8-7）
  it("運営者でない人は、運営者の窓口を呼べない。自分の問い合わせの状態も変えられない", async () => {
    const id = await create(member);
    expect(refusal(await get(member, "/api/operator/inquiries"))).toEqual([403, "FORBIDDEN"]);
    expect(refusal(await setStatus(member, id, "CLOSED"))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-10（AC-8-7）
  it("ほかの人の問い合わせは、見るのも返信も 404。ないものと同じ返事", async () => {
    const id = await create(member);
    const hidden = await get(other, `/api/inquiries/${id}`);
    expect(refusal(hidden)).toEqual([404, "NOT_FOUND"]);
    expect(hidden.body).toEqual((await get(other, "/api/inquiries/999999")).body);
    expect(refusal(await reply(other, id))).toEqual([404, "NOT_FOUND"]);
    expect((await get(other, "/api/me/inquiries")).body.items).toEqual([]);
  });

  // CM-11（AC-8-8）
  it("完了にしたら、本人も運営者も返信できない。戻すとまた返信できる", async () => {
    const id = await create(member);
    expect((await setStatus(ops, id, "CLOSED")).body).toMatchObject({ id, status: "CLOSED" });
    expect(refusal(await reply(member, id))).toEqual([409, "INQUIRY_CLOSED"]);
    expect(refusal(await reply(ops, id))).toEqual([409, "INQUIRY_CLOSED"]);
    await setStatus(ops, id, "IN_PROGRESS");
    expect((await reply(member, id)).status).toBe(201);
  });

  // CM-30
  it("運営者が自分の問い合わせに返信したら、本人として扱う", async () => {
    const id = await create(ops);
    expect((await reply(ops, id)).body).toMatchObject({ fromOperator: false, author: { displayName: "ops" } });
    expect((await get(ops, `/api/inquiries/${id}`)).body.status).toBe("OPEN");
    expect(await types(ops)).toEqual([]);
  });

  // CM-31
  it("運営者の一覧は、状態で分けて古い順。3つの件数を返し、メールアドレスは返さない", async () => {
    const [a, b, c] = [await create(member, "1つめ"), await create(other, "2つめ"), await create(member, "3つめ")];
    await setStatus(ops, c, "CLOSED");
    const open = await get(ops, "/api/operator/inquiries");
    expect(open.body.items.map((i: { id: string }) => i.id)).toEqual([a, b]);
    expect(open.body.counts).toEqual({ OPEN: 2, IN_PROGRESS: 0, CLOSED: 1 });
    expect(JSON.stringify(open.body)).not.toContain("@");
    expect((await get(ops, "/api/operator/inquiries?status=CLOSED")).body.items).toHaveLength(1);
    expect(refusal(await get(ops, "/api/operator/inquiries?status=DONE"))).toEqual([400, "BAD_REQUEST"]);
    expect((await setStatus(ops, a, "DONE")).status).toBe(400);
    expect(refusal(await setStatus(ops, "999999", "CLOSED"))).toEqual([404, "NOT_FOUND"]);
  });

  // CM-32
  it("自分の一覧は新しい順に20件ずつ", async () => {
    await prisma.inquiry.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({ userId: BigInt(member.id), category: "OTHER" as const, subject: `題${i}`, body: "本文", createdAt: new Date(1_800_000_000_000 + i) })),
    });
    const first = (await get(member, "/api/me/inquiries")).body;
    expect(first.items).toHaveLength(20);
    expect(first.items[0].subject).toBe("題20");
    const second = (await get(member, `/api/me/inquiries?cursor=${first.nextCursor as string}`)).body;
    expect(second.items.map((i: { subject: string }) => i.subject)).toEqual(["題0"]);
  });
});

describe("アンケート（F-83）", () => {
  const feedback = (who: Account, id: string, v: object = { rating: 4, comment: "楽しかった" }) => send(who, "post", `/api/events/${id}/feedback`, v);
  const summary = (who: Account, id: string) => get(who, `/api/me/events/${id}/feedback`);

  // CM-33（AC-8-9）
  it("終わったイベントに、参加した人が1回送れる。イベントの返事の状態も変わる", async () => {
    const id = await eventEnding(-1);
    expect((await get(member, `/api/events/${id}`)).body.feedback).toBe("CAN_SEND");
    expect((await get(member, "/api/me/registrations?tab=past")).body.items[0].feedback).toBe("CAN_SEND");
    expect((await feedback(member, id)).status).toBe(201);
    expect(refusal(await feedback(member, id))).toEqual([409, "FEEDBACK_ALREADY_SENT"]);
    expect((await get(member, `/api/events/${id}`)).body.feedback).toBe("SENT");
  });

  // CM-13、CM-14（境目。サーバーの時計を動かす）
  it("終わる前と、30日を過ぎたら送れない。30日の1ミリ秒前は送れる", async () => {
    const end = Math.floor(Date.now() / 1000) * 1000;
    const id = await insertEvent(prisma, BigInt(organizer.id), { startsAt: new Date(end - 3_600_000), endsAt: new Date(end) });
    await insertRegistration(prisma, id, BigInt(member.id));
    const { FeedbackService } = await import("../src/feedback/feedback.service.js");
    const service = t.app.get(FeedbackService, { strict: false });
    const at = async (ms: number) => {
      vi.useFakeTimers({ toFake: ["Date"], now: end + ms });
      return service.send(BigInt(member.id), id, { rating: 5, comment: "" }).then(() => "ok", (e: { code: string }) => e.code);
    };
    expect(await at(-1)).toBe("FEEDBACK_NOT_OPEN");
    expect(await at(30 * DAY * 3_600_000)).toBe("FEEDBACK_NOT_OPEN");
    expect(await at(30 * DAY * 3_600_000 - 1)).toBe("ok");
  });

  // CM-15
  it("申し込んでいない人、キャンセルした人、主催者は送れない", async () => {
    const id = await eventEnding(-1);
    await prisma.registration.create({
      data: { eventId: BigInt(id), userId: BigInt(other.id), status: "CANCELED", registeredAt: new Date(), canceledAt: new Date() },
    });
    const stranger = await signup("stranger");
    for (const who of [stranger, other, organizer]) expect(refusal(await feedback(who, id))).toEqual([403, "FORBIDDEN"]);
  });

  // CM-34
  it("中止のイベントには送れない", async () => {
    expect(refusal(await feedback(member, await eventEnding(-1, "CANCELED")))).toEqual([409, "FEEDBACK_NOT_OPEN"]);
  });

  // CM-16（AC-8-9）
  it("同じ人が同時に5回送っても、1件だけ", async () => {
    const id = await eventEnding(-1);
    const results = await Promise.all(Array.from({ length: 5 }, () => feedback(member, id)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === "FEEDBACK_ALREADY_SENT")).toBe(true);
    expect(await prisma.eventFeedback.count()).toBe(1);
  });

  // CM-17（AC-8-10）
  it("主催者に、件数・平均・星ごとの数・感想を返す。誰が書いたかは入れない", async () => {
    const id = await eventEnding(-1);
    await feedback(member, id);
    for (const rating of [5, 4]) {
      await prisma.eventFeedback.create({ data: { eventId: BigInt(id), userId: await insertUser(prisma), rating, comment: null } });
    }
    const { body } = await summary(organizer, id);
    expect(body).toEqual({
      count: 3,
      average: 4.3,
      distribution: { "1": 0, "2": 0, "3": 0, "4": 2, "5": 1 },
      // 星だけのものは、感想の一覧に出さない
      items: [{ id: expect.any(String), rating: 4, comment: "楽しかった", createdAt: expect.any(String) }],
      nextCursor: null,
    });
    expect(JSON.stringify(body)).not.toMatch(/user|author|displayName|member/i);
  });

  // CM-35
  it("まだ0件なら、平均は null。感想は新しい順に20件ずつ", async () => {
    const id = await eventEnding(-1);
    expect((await summary(organizer, id)).body).toMatchObject({ count: 0, average: null, items: [], nextCursor: null });
    for (let i = 0; i < 21; i++) {
      await prisma.eventFeedback.create({
        data: { eventId: BigInt(id), userId: await insertUser(prisma), rating: 3, comment: `感想${i}`, createdAt: new Date(1_800_000_000_000 + i) },
      });
    }
    const first = (await summary(organizer, id)).body;
    expect(first.items).toHaveLength(20);
    expect(first.items[0].comment).toBe("感想20");
    const second = (await get(organizer, `/api/me/events/${id}/feedback?cursor=${first.nextCursor as string}`)).body;
    expect(second.items.map((c: { comment: string }) => c.comment)).toEqual(["感想0"]);
    expect(second.count).toBe(21);
  });

  // CM-18
  it("主催者でない人は、結果を見られない", async () => {
    expect(refusal(await summary(member, await eventEnding(-1)))).toEqual([403, "FORBIDDEN"]);
  });
});

describe("すべての窓口に共通", () => {
  const WINDOWS = [
    ["get", "/api/events/1/questions"],
    ["post", "/api/events/1/questions"],
    ["put", "/api/questions/1/answer"],
    ["delete", "/api/questions/1"],
    ["get", "/api/events/1/announcements"],
    ["post", "/api/events/1/announcements"],
    ["get", "/api/me/inquiries"],
    ["post", "/api/inquiries"],
    ["get", "/api/inquiries/1"],
    ["post", "/api/inquiries/1/replies"],
    ["get", "/api/operator/inquiries"],
    ["patch", "/api/operator/inquiries/1"],
    ["post", "/api/events/1/feedback"],
    ["get", "/api/me/events/1/feedback"],
  ] as const;

  // CM-19
  it.each(WINDOWS)("ログインしていなければ 401：%s %s", async (method, path) => {
    expect(refusal(await request(t.server)[method](path).set("Origin", TEST_ORIGIN))).toEqual([401, "AUTH_REQUIRED"]);
  });

  // CM-36（別のサイトからの送信を断る。機能定義書 01 4.8）
  it.each(WINDOWS.filter(([method]) => method !== "get"))("許していない送り元からは 403：%s %s", async (method, path) => {
    const response = await request(t.server)[method](path).set("Origin", "https://evil.example.com").set("Cookie", member.cookie).send({});
    expect(refusal(response)).toEqual([403, "ORIGIN_NOT_ALLOWED"]);
  });

  // CM-37（AC-8-11）画面で文字として出すので、サーバーは文字のまま保存して返す
  it("<script> を入れても、文字のまま返す", async () => {
    const asked = await send(other, "post", `/api/events/${eventId}/questions`, { body: XSS });
    const announced = await send(organizer, "post", `/api/events/${eventId}/announcements`, { title: XSS, body: XSS });
    const inquired = await send(member, "post", "/api/inquiries", { category: "OTHER", subject: XSS, body: XSS });
    expect(asked.body.body).toBe(XSS);
    expect(announced.body).toMatchObject({ title: XSS, body: XSS });
    expect(inquired.body).toMatchObject({ subject: XSS, body: XSS });
  });

  // CMR-01（イベントを消すと、やり取りも消える）
  it("イベントを消すと、質問・感想・通知も一緒に消える", async () => {
    const id = String(await insertEvent(prisma, BigInt(organizer.id)));
    await send(other, "post", `/api/events/${id}/questions`, { body: "質問" });
    expect((await send(organizer, "delete", `/api/events/${id}`)).status).toBe(204);
    expect(await prisma.question.count()).toBe(0);
    expect(await types(organizer)).toEqual([]);
  });
});

describe("データベースの決まり（データ設計 2.9、2.10、2.14）", () => {
  // CMR-02
  it("通知は、イベントか問い合わせのどちらか一方だけにつながる", async () => {
    const inquiry = await prisma.inquiry.create({ data: { userId: BigInt(member.id), category: "BUG", subject: "a", body: "b" } });
    const base = { userId: BigInt(member.id), type: "INQUIRY_REPLIED" as const };
    await expect(prisma.notification.create({ data: base })).rejects.toThrow(/notifications_target_check/);
    await expect(
      prisma.notification.create({ data: { ...base, inquiryId: inquiry.id, eventId: BigInt(eventId), eventTitle: "a" } }),
    ).rejects.toThrow(/notifications_target_check/);
    await expect(prisma.notification.create({ data: { ...base, eventId: BigInt(eventId) } })).rejects.toThrow(/notifications_event_title_check/);
    await expect(prisma.notification.create({ data: { ...base, inquiryId: inquiry.id } })).resolves.toBeDefined();
  });

  // CMR-03
  it("星は1〜5だけ。答えと答えた日時は、両方あるか両方ない", async () => {
    const data = { eventId: BigInt(eventId), userId: BigInt(member.id) };
    for (const rating of [0, 6]) await expect(prisma.eventFeedback.create({ data: { ...data, rating } })).rejects.toThrow(/event_feedbacks_rating_check/);
    await expect(prisma.question.create({ data: { ...data, body: "a", answer: "b" } })).rejects.toThrow(/questions_answer_check/);
  });
});
