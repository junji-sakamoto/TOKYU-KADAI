// デモのデータ(scripts/demo/seed.ts。docs/データ設計.md 5章、観点表 03 窓口 DM-05〜08)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "../scripts/demo/seed.js";
import { type Availability, computeAvailability } from "../src/events/availability.js";
import { OrganizerRepository } from "../src/organizer/organizer.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";

let prisma: PrismaService;
beforeAll(() => {
  prisma = new PrismaService();
});
afterAll(async () => {
  // ほかのテストに、デモのデータを残さない
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe("デモのデータ", () => {
  it("DM-05：2回流しても、数が増えない。カテゴリは残る", async () => {
    const first = await seedDemo(prisma, "x");
    expect(await seedDemo(prisma, "x")).toEqual(first);
    expect(first.events).toBe(20);
    expect(await prisma.category.count()).toBe(8);
  });

  // 日付が変わる前後(日本時間)でも、データの決まりが守られること
  it.each([undefined, "2026-12-31T14:59:00.000Z", "2026-12-31T15:01:00.000Z"])("DM-06：参加者数が、申し込み中の行の数と合う(%s)", async (at) => {
    const now = at ? new Date(at) : new Date();
    await seedDemo(prisma, "x", now);
    const events = await prisma.event.findMany({ include: { registrations: true } });
    // 合わないイベントの題を集め、1つもないことを確かめる
    const wrongCount = events.filter((e) => e.registrations.filter((r) => r.status === "REGISTERED").length !== e.registeredCount);
    expect(wrongCount.map((e) => e.title)).toEqual([]);
    // 申し込みは締め切りまで、キャンセルは申し込みのあと。どちらも、これから先の日時ではない
    const wrongTime = events.filter((e) =>
      e.registrations.some(
        (r) => r.registeredAt > now || r.registeredAt > e.deadlineAt || (r.canceledAt !== null && (r.canceledAt > now || r.canceledAt < r.registeredAt)),
      ),
    );
    expect(wrongTime.map((e) => e.title)).toEqual([]);
  });

  it("DM-08：日ごとの申込数のグラフが、何日にもわたる", async () => {
    await seedDemo(prisma, "x");
    const event = await prisma.event.findFirstOrThrow({ where: { title: "React 入門ハンズオン" } });
    const daily = await new OrganizerRepository(prisma).dailyCounts(event.id);
    expect(daily.size).toBeGreaterThanOrEqual(10);
    expect([...daily.values()].reduce((a, b) => a + b, 0)).toBe(24);
  });

  it("DM-07：受付の状態が、7種類ともそろう", async () => {
    const now = new Date();
    await seedDemo(prisma, "x", now);
    const events = await prisma.event.findMany({ where: { status: { not: "DRAFT" } } });
    const all: Availability[] = ["CANCELED", "ENDED", "ONGOING", "CLOSED", "FULL", "FEW_LEFT", "OPEN"];
    expect(new Set(events.map((event) => computeAvailability(event, now)))).toEqual(new Set(all));
  });
});
