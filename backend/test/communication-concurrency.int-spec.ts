// やり取りの同時の操作（docs/テスト設計/07_同時の申し込み.md 段階8 CC-10〜13、docs/データ設計.md 2.10〜2.13）。
// どちらが先でも、送った人数・通知・状態が食い違わないこと。両方の順番が起きたことも数えて確かめる
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AnnouncementsRepository } from "../src/announcements/announcements.repository.js";
import { EventsRepository } from "../src/events/events.repository.js";
import { InquiriesRepository } from "../src/inquiries/inquiries.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { QuestionsRepository } from "../src/questions/questions.repository.js";
import { RegistrationsRepository } from "../src/registrations/registrations.repository.js";
import { truncateAll } from "./support/database.js";
import { insertEvent, insertRegistration, insertUser } from "./support/events.js";

const ROUNDS = 30;

let prisma: PrismaService;
let organizer: bigint;
let user: bigint;

beforeAll(() => {
  prisma = new PrismaService();
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  [organizer, user] = [await insertUser(prisma, "主催者"), await insertUser(prisma, "参加者")];
});

/** 2つの操作をぶつける。回ごとに、遅らせる側（交互）と長さを変える。
 * パソコンが混んでいても両方の順番が起きるよう、長めの差も混ぜる */
function collide<A, B>(round: number, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const delay = [0, 5, 15, 30, 60][Math.floor(round / 2) % 5] ?? 0;
  const after = async <T>(ms: number, action: () => Promise<T>): Promise<T> => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return action();
  };
  return Promise.all([after(round % 2 === 0 ? delay : 0, first), after(round % 2 === 0 ? 0 : delay, second)]);
}

const rounds = Array.from({ length: ROUNDS }, (_, i) => i);

describe("やり取りの同時の操作", () => {
  // CC-10
  it("お知らせとキャンセル：送った人数と、通知の数が同じ", async () => {
    const [announcements, registrations] = [new AnnouncementsRepository(prisma), new RegistrationsRepository(prisma)];
    const counts = new Set<number>();
    for (const round of rounds) {
      const id = await insertEvent(prisma, organizer);
      await insertRegistration(prisma, id, user);
      await insertRegistration(prisma, id, await insertUser(prisma));
      const [sent] = await collide(
        round,
        () => announcements.send(id, { title: "題", body: "本文" }, new Date()),
        () => registrations.cancel(id, user, new Date()),
      );
      if (sent.kind !== "ok") throw new Error(`送れなかった: ${sent.kind}`);
      counts.add(sent.announcement.recipientCount);
      expect(await prisma.notification.count({ where: { eventId: id, type: "ANNOUNCEMENT" } })).toBe(sent.announcement.recipientCount);
    }
    expect([...counts].sort()).toEqual([1, 2]);
  });

  // CC-11
  it("答えると本人が消す：どちらかだけが成功する", async () => {
    const questions = new QuestionsRepository(prisma);
    const outcomes = new Set<string>();
    const eventId = await insertEvent(prisma, organizer);
    for (const round of rounds) {
      const { id } = await prisma.question.create({ data: { eventId, userId: user, body: "質問" } });
      const [answered, deleted] = await collide(
        round,
        () => questions.answer(id, eventId, "答え", new Date()),
        () => questions.deleteUnanswered(id, user),
      );
      expect(answered.kind === "ok").toBe(!deleted);
      expect(await prisma.question.count({ where: { id } })).toBe(deleted ? 0 : 1);
      outcomes.add(deleted ? "消した" : "答えた");
    }
    expect(outcomes.size).toBe(2);
  });

  // CC-12
  it("返信と完了：返信できたなら完了より前。完了のあとの返信は残らない", async () => {
    const inquiries = new InquiriesRepository(prisma);
    const outcomes = new Set<string>();
    for (const round of rounds) {
      const { id } = await inquiries.create(user, { category: "BUG", subject: "題", body: "本文" }, new Date());
      const [reply] = await collide(
        round,
        () => inquiries.reply(id, organizer, true, "返信"),
        () => inquiries.setStatus(id, "CLOSED"),
      );
      outcomes.add(reply.kind);
      // 返信が先でも、あとから来た完了が「対応中」に書き戻されない
      expect((await prisma.inquiry.findUniqueOrThrow({ where: { id } })).status).toBe("CLOSED");
      expect(await prisma.inquiryReply.count({ where: { inquiryId: id } })).toBe(reply.kind === "ok" ? 1 : 0);
    }
    expect([...outcomes].sort()).toEqual(["closed", "ok"]);
  });

  // CC-13
  it("質問と中止：質問できたなら中止より前。断られたら通知も残らない", async () => {
    const [questions, events] = [new QuestionsRepository(prisma), new EventsRepository(prisma)];
    const outcomes = new Set<string>();
    for (const round of rounds) {
      const id = await insertEvent(prisma, organizer);
      const [asked, canceled] = await collide(
        round,
        () => questions.ask(id, user, "質問", new Date()),
        () => events.cancel(id, new Date()),
      );
      expect(canceled).not.toBeNull();
      outcomes.add(asked.kind);
      const n = asked.kind === "ok" ? 1 : 0;
      expect(await prisma.question.count({ where: { eventId: id } })).toBe(n);
      expect(await prisma.notification.count({ where: { eventId: id, type: "QUESTION_POSTED" } })).toBe(n);
    }
    expect([...outcomes].sort()).toEqual(["notOpen", "ok"]);
  });

  // CC-15 中止の途中（まだ確定していない）に届いた質問・答え・お知らせは、中止が確定するのを待って断る。
  // 中止を途中で止めておくので、順番は毎回同じになる
  it("中止の途中に届いた質問・答え・お知らせは、確定を待って断る", async () => {
    const questions = new QuestionsRepository(prisma);
    const eventId = await insertEvent(prisma, organizer);
    await insertRegistration(prisma, eventId, user);
    const { id } = await prisma.question.create({ data: { eventId, userId: user, body: "前の質問" } });
    const announcements = new AnnouncementsRepository(prisma);
    const pending = await prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id: eventId }, data: { status: "CANCELED", canceledAt: new Date() } });
      const results = [
        questions.ask(eventId, user, "質問", new Date()),
        questions.answer(id, eventId, "答え", new Date()),
        announcements.send(eventId, { title: "題", body: "本文" }, new Date()),
      ];
      await new Promise((resolve) => setTimeout(resolve, 300));
      // 配列に包んで返す（そのまま返すと、中止を確定する前に答えを待ってしまい、止まる）
      return { results };
    });
    expect((await Promise.all(pending.results)).map((r) => r.kind)).toEqual(["notOpen", "notOpen", "notOpen"]);
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.question.findMany({ select: { answer: true } })).toEqual([{ answer: null }]);
  });

  // CC-14
  it("2人の主催者の画面から同時に答えても、通知は1回だけ", async () => {
    const questions = new QuestionsRepository(prisma);
    const eventId = await insertEvent(prisma, organizer);
    const { id } = await prisma.question.create({ data: { eventId, userId: user, body: "質問" } });
    await Promise.all(["A", "B", "C"].map((answer) => questions.answer(id, eventId, answer, new Date())));
    expect(await prisma.notification.count({ where: { type: "QUESTION_ANSWERED" } })).toBe(1);
  });
});
