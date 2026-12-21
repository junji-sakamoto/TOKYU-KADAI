// イベントのテストで使う、データを直接入れる道具（段階2。申し込みの窓口ができる前に書いたテストのため、申し込みの行もここで入れる。終わったイベントへの申し込みなど、窓口では作れない場面にも使う）
import type { Prisma } from "../../src/generated/prisma/client.js";
import type { PrismaService } from "../../src/prisma/prisma.service.js";

const HOUR = 3_600_000;

/** 今から h 時間後 */
export const hoursFromNow = (h: number) => new Date(Date.now() + h * HOUR);

/** ユーザーを直接入れる */
export async function insertUser(prisma: PrismaService, name = "太郎"): Promise<bigint> {
  const user = await prisma.user.create({
    data: { email: `${name}-${Math.random().toString(36).slice(2)}@example.com`, passwordHash: "x", displayName: name },
  });
  return user.id;
}

/** イベントを直接入れる。何も渡さなければ、明日始まる、定員10の公開中の会場のイベント */
export async function insertEvent(
  prisma: PrismaService,
  organizerId: bigint,
  overrides: Partial<Prisma.EventUncheckedCreateInput> = {},
): Promise<bigint> {
  const startsAt = (overrides.startsAt as Date | undefined) ?? hoursFromNow(24);
  const event = await prisma.event.create({
    data: {
      organizerId,
      categoryId: 1,
      title: "React 入門",
      description: "説明",
      status: "PUBLISHED",
      format: "VENUE",
      venue: "会場",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * HOUR),
      deadlineAt: startsAt,
      capacity: 10,
      publishedAt: new Date(),
      ...overrides,
    },
  });
  return event.id;
}

/** 申し込み中の行を入れ、参加者数を1足す（申し込みの窓口と同じ結果を作る） */
export async function insertRegistration(prisma: PrismaService, eventId: bigint, userId: bigint): Promise<void> {
  await prisma.$transaction([
    prisma.registration.create({ data: { eventId, userId, status: "REGISTERED", registeredAt: new Date() } }),
    prisma.event.update({ where: { id: eventId }, data: { registeredCount: { increment: 1 } } }),
  ]);
}
