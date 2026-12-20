import { Injectable } from "@nestjs/common";
import { type Category, type Event, Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Cursor } from "./cursor.js";
import type { EventData } from "./events.schemas.js";

export type { Category };

/** 一覧と詳細で使う、主催者・カテゴリ・タグの付いたイベント */
const WITH_RELATIONS = {
  organizer: { select: { id: true, displayName: true } },
  category: true,
  tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: "asc" } } },
} satisfies Prisma.EventInclude;

export type EventRow = Prisma.EventGetPayload<{ include: typeof WITH_RELATIONS }>;

/** 1回に返す件数（機能一覧 3.6） */
export const PAGE_SIZE = 20;

export type EventPage = { rows: EventRow[]; next: Cursor | null };

/** 定員を、今の参加者数より少なくしようとした */
export const CAPACITY_TOO_SMALL = "capacityTooSmall" as const;
/** 申し込み中の人がいるので消せない */
export const HAS_REGISTRATIONS = "hasRegistrations" as const;
/** 直そうとしたときに、もう中止か開始済みだった */
export const NOT_OPEN = "notOpen" as const;

/** イベント、タグ、カテゴリの読み書き（docs/データ設計.md 2.4〜2.8、4章。観点表 01 EVR） */
@Injectable()
export class EventsRepository {
  constructor(private readonly prisma: PrismaService) {}

  categories(): Promise<Category[]> {
    return this.prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  }

  async categoryExists(id: number): Promise<boolean> {
    return (await this.prisma.category.count({ where: { id } })) > 0;
  }

  findById(id: bigint): Promise<EventRow | null> {
    return this.prisma.event.findUnique({ where: { id }, include: WITH_RELATIONS });
  }

  /** イベントとタグを、1つのトランザクションで作る（機能定義書 02 3章 UC-7） */
  async create(
    data: EventData & { organizerId: bigint; status: "DRAFT" | "PUBLISHED"; publishedAt: Date | null },
  ): Promise<bigint> {
    const { tags, ...event } = data;
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.event.create({ data: event, select: { id: true } });
      await attachTags(tx, created.id, tags);
      return created.id;
    });
  }

  /**
   * 送られた項目だけを直す（機能定義書 02 4.4、データ設計 4.4）。
   * 定員は「今の参加者数より少なくない」ときだけ変える条件付きの UPDATE にする。直している最中に申し込みが増えても守られる。
   * 下書き、または公開中でまだ始まっていないときだけ直す（確かめたあとに別の操作で中止・開始されても書き換えない）。
   * 下書きは、開始が過ぎていても直せる（直してから公開するため。機能定義書 02 4.4）。
   * 開始の日時を変えたら、申し込みの「リマインダーを送った」印を空に戻す。タグは、つながりをすべて消してから付け直す
   */
  async update(
    id: bigint,
    data: Partial<EventData>,
    options: { startsAtChanged: boolean; now: Date },
  ): Promise<"ok" | typeof CAPACITY_TOO_SMALL | typeof NOT_OPEN> {
    const { tags, ...event } = data;
    return this.prisma.$transaction(async (tx) => {
      const open: Prisma.EventWhereInput = {
        id,
        OR: [{ status: "DRAFT" }, { status: "PUBLISHED", startsAt: { gt: options.now } }],
      };
      const where: Prisma.EventWhereInput =
        event.capacity === undefined ? open : { ...open, registeredCount: { lte: event.capacity } };
      const { count } = await tx.event.updateMany({ where, data: event });
      if (count === 0) {
        // どちらの条件で止まったかを見分ける
        const stillOpen = await tx.event.count({ where: open });
        return stillOpen > 0 ? CAPACITY_TOO_SMALL : NOT_OPEN;
      }
      if (options.startsAtChanged) {
        await tx.registration.updateMany({ where: { eventId: id }, data: { reminderSentAt: null } });
      }
      if (tags) {
        await tx.eventTag.deleteMany({ where: { eventId: id } });
        await attachTags(tx, id, tags);
      }
      return "ok";
    });
  }

  /** 下書きを公開する。下書きのときだけ変える（同時に2回押しても1回だけ） */
  async publish(id: bigint, now: Date): Promise<boolean> {
    const { count } = await this.prisma.event.updateMany({
      where: { id, status: "DRAFT" },
      data: { status: "PUBLISHED", publishedAt: now },
    });
    return count > 0;
  }

  /** 中止する。公開中で、まだ始まっていないときだけ（機能定義書 02 4.6）。申し込みの行と参加者数はそのまま残す */
  async cancel(id: bigint, now: Date): Promise<boolean> {
    const { count } = await this.prisma.event.updateMany({
      where: { id, status: "PUBLISHED", startsAt: { gt: now } },
      data: { status: "CANCELED", canceledAt: now },
    });
    return count > 0;
  }

  /**
   * 消す。申し込み中の人が0人のときだけ（条件付きの DELETE。データ設計 4.8）。
   * タグとのつながり、キャンセル済みの申し込みは、外部キーの ON DELETE CASCADE で一緒に消える
   */
  async delete(id: bigint): Promise<"ok" | typeof HAS_REGISTRATIONS> {
    const { count } = await this.prisma.event.deleteMany({ where: { id, registeredCount: 0 } });
    return count > 0 ? "ok" : HAS_REGISTRATIONS;
  }

  /** 公開中で、まだ終わっていないものを、開始の早い順に（キーセット方式。データ設計 4.1） */
  listPublished(now: Date, cursor: Cursor | null): Promise<EventPage> {
    return this.page({ status: "PUBLISHED", endsAt: { gt: now } }, cursor);
  }

  /** その人が主催する、公開中で、まだ終わっていないもの（機能定義書 01 F-05） */
  listPublishedByOrganizer(organizerId: bigint, now: Date, cursor: Cursor | null): Promise<EventPage> {
    return this.page({ organizerId, status: "PUBLISHED", endsAt: { gt: now } }, cursor);
  }

  /** 1件多く取り、続きがあるかを知る。開始が同じものは ID の順にする */
  private async page(where: Prisma.EventWhereInput, cursor: Cursor | null): Promise<EventPage> {
    const after: Prisma.EventWhereInput | undefined = cursor
      ? {
          OR: [
            { startsAt: { gt: cursor.startsAt } },
            { startsAt: cursor.startsAt, id: { gt: cursor.id } },
          ],
        }
      : undefined;
    const rows = await this.prisma.event.findMany({
      where: after ? { AND: [where, after] } : where,
      include: WITH_RELATIONS,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: PAGE_SIZE + 1,
    });
    if (rows.length <= PAGE_SIZE) return { rows, next: null };
    const shown = rows.slice(0, PAGE_SIZE);
    const last = shown[shown.length - 1];
    return { rows: shown, next: { startsAt: last.startsAt, id: last.id } };
  }

  /**
   * その人が申し込み中のイベントの ID。一覧の20件の ID でまとめて1回だけ調べる（N+1 を避ける。データ設計 4.1）
   */
  async registeredEventIds(userId: bigint, eventIds: bigint[]): Promise<Set<bigint>> {
    if (eventIds.length === 0) return new Set();
    const rows = await this.prisma.registration.findMany({
      where: { userId, status: "REGISTERED", eventId: { in: eventIds } },
      select: { eventId: true },
    });
    return new Set(rows.map((row) => row.eventId));
  }

  /**
   * タグの候補：その文字で始まり、公開中のイベントに使われているタグを、使われている数の多い順に10件（機能定義書 02 4.8）。
   * LIKE の % と _ は、文字として扱うようにエスケープする
   */
  async suggestTags(prefix: string): Promise<string[]> {
    const pattern = `${prefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT t.name
      FROM tags t
      JOIN event_tags et ON et.tag_id = t.id
      JOIN events e ON e.id = et.event_id
      WHERE e.status = 'PUBLISHED' AND t.name LIKE ${pattern}
      GROUP BY t.name
      ORDER BY count(*) DESC, t.name ASC
      LIMIT 10`;
    return rows.map((row) => row.name);
  }
}

/** タグを、なければ作ってから、イベントにつなぐ。名前は正規化済みのものを渡す（データ設計 2.5） */
async function attachTags(tx: Prisma.TransactionClient, eventId: Event["id"], names: string[]): Promise<void> {
  if (names.length === 0) return;
  // 同時に同じタグを作っても、「重ならない」制約と skipDuplicates で1行だけになる
  await tx.tag.createMany({ data: names.map((name) => ({ name })), skipDuplicates: true });
  const tags = await tx.tag.findMany({ where: { name: { in: names } }, select: { id: true } });
  await tx.eventTag.createMany({ data: tags.map((tag) => ({ eventId, tagId: tag.id })) });
}
