// リマインダーの相手の選び方の境目（docs/テスト設計/01_リポジトリ.md NR-05、docs/機能定義書/06_通知.md 4.5）。
// 時刻を1ミリ秒の単位で決めたいので、窓口を通さずに確かめる。二度送らないことなどは notifications.int-spec.ts
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { NotificationsRepository } from "../src/notifications/notifications.repository.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";
import { insertEvent, insertRegistration, insertUser } from "./support/events.js";

let prisma: PrismaService;
let repo: NotificationsRepository;

beforeAll(() => {
  prisma = new PrismaService();
  repo = new NotificationsRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});

const NOW = new Date("2027-01-09T01:00:00.000Z");
const DAY = 86_400_000;
const after = (ms: number) => new Date(NOW.getTime() + ms);

// NR-05
it.each<[string, Parameters<typeof insertEvent>[2], "REGISTERED" | "CANCELED", number]>([
  ["ちょうど24時間後に始まる", { startsAt: after(DAY) }, "REGISTERED", 1],
  ["24時間と1ミリ秒後に始まる", { startsAt: after(DAY + 1) }, "REGISTERED", 0],
  ["1ミリ秒後に始まる", { startsAt: after(1) }, "REGISTERED", 1],
  ["今ちょうど始まる", { startsAt: NOW }, "REGISTERED", 0],
  ["申し込みをキャンセルした", { startsAt: after(DAY / 2) }, "CANCELED", 0],
  ["中止のイベント", { startsAt: after(DAY / 2), status: "CANCELED", canceledAt: NOW }, "REGISTERED", 0],
])("リマインダーの相手：%s", async (_label, overrides, status, expected) => {
  const id = await insertEvent(prisma, await insertUser(prisma, "主催者"), overrides);
  await insertRegistration(prisma, id, await insertUser(prisma, "参加者"));
  if (status === "CANCELED") {
    await prisma.registration.updateMany({ data: { status, canceledAt: NOW } });
    await prisma.event.update({ where: { id }, data: { registeredCount: 0 } });
  }
  expect(await repo.claimReminders(NOW)).toHaveLength(expected);
  expect(await prisma.notification.count({ where: { type: "REMINDER" } })).toBe(expected);
  expect(await prisma.registration.count({ where: { reminderSentAt: { not: null } } })).toBe(expected);
});
