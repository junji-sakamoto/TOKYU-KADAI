import { Injectable } from "@nestjs/common";
import { type Category, type Event, Prisma } from "../generated/prisma/client.js";
import { type CreatedNotification, insertForRegistrants } from "../notifications/notifications.sql.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Cursor } from "./cursor.js";
import type { EventData } from "./events.schemas.js";
import type { EventOrder, EventSearch } from "./search.js";

export type { Category };

/** 一覧と詳細で使う、主催者・カテゴリ・タグの付いたイベント */
const WITH_RELATIONS = {
  organizer: { select: { id: true, displayName: true } },
  category: true,
  tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: "asc" } } },
  // 質問の数。同じ1回の SQL の中で数える（N+1 にならない）
  _count: { select: { questions: true } },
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
/** 直せた。同じトランザクションで作った通知（COMMIT のあとに送る）も返す */
export type Updated = { kind: "ok"; notifications: CreatedNotification[] };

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
   * 開始の日時を変えたら、申し込みの「リマインダーを送った」印を空に戻す。タグは、つながりをすべて消してから付け直す。
   * notifyRegistrants なら、申し込み中の人に「変更」の通知を、同じトランザクションで作る（機能定義書 06 4.4）
   */
  async update(
    id: bigint,
    data: Partial<EventData>,
    options: { startsAtChanged: boolean; notifyRegistrants?: boolean; now: Date },
  ): Promise<Updated | typeof CAPACITY_TOO_SMALL | typeof NOT_OPEN> {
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
      // タイトルを同時に変えたときも、新しいタイトルで通知を作る（UPDATE のあとに読むため）
      const notifications = options.notifyRegistrants
        ? await insertForRegistrants(tx, id, "EVENT_UPDATED", options.now)
        : [];
      return { kind: "ok", notifications } satisfies Updated;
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

  /**
   * 中止する。公開中で、まだ始まっていないときだけ（機能定義書 02 4.6）。申し込みの行と参加者数はそのまま残す。
   * 申し込み中の人への「中止」の通知を、同じトランザクションで作って返す。中止できなければ null
   */
  async cancel(id: bigint, now: Date): Promise<CreatedNotification[] | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.event.updateMany({
        where: { id, status: "PUBLISHED", startsAt: { gt: now } },
        data: { status: "CANCELED", canceledAt: now },
      });
      if (count === 0) return null;
      return insertForRegistrants(tx, id, "EVENT_CANCELED", now);
    });
  }

  /**
   * 消す。申し込み中の人が0人のときだけ（条件付きの DELETE。データ設計 4.8）。
   * タグとのつながり、キャンセル済みの申し込みは、外部キーの ON DELETE CASCADE で一緒に消える
   */
  async delete(id: bigint): Promise<"ok" | typeof HAS_REGISTRATIONS> {
    const { count } = await this.prisma.event.deleteMany({ where: { id, registeredCount: 0 } });
    return count > 0 ? "ok" : HAS_REGISTRATIONS;
  }

  /**
   * 探す（機能定義書 03、データ設計 4.5）。公開中のもののうち、これから（終わっていない）か過去（終わった）を、条件で絞り、並べ替える。
   * キーセット方式で20件ずつ（データ設計 4.1）
   */
  listPublished(now: Date, search: EventSearch, cursor: Cursor | null): Promise<EventPage> {
    return this.page(
      {
        AND: [
          { status: "PUBLISHED", endsAt: search.past ? { lte: now } : { gt: now } },
          ...searchConditions(this.prisma, search, now),
        ],
      },
      search.order,
      cursor,
    );
  }

  /** その人が主催する、公開中で、まだ終わっていないもの（機能定義書 01 F-05）。開始の早い順 */
  listPublishedByOrganizer(organizerId: bigint, now: Date, cursor: Cursor | null): Promise<EventPage> {
    return this.page({ organizerId, status: "PUBLISHED", endsAt: { gt: now } }, "start", cursor);
  }

  /**
   * その人が申し込み中のイベント（機能定義書 04 4.3、F-34）。キャンセル済みの申し込みは出さない。
   * - これから：終わっていないもの（中止も含む）を、開始の早い順
   * - 過去：終わったもの（中止を除く）を、開始の新しい順
   */
  listRegistered(userId: bigint, past: boolean, now: Date, cursor: Cursor | null): Promise<EventPage> {
    const registered: Prisma.EventWhereInput = { registrations: { some: { userId, status: "REGISTERED" } } };
    return past
      ? this.page({ ...registered, status: "PUBLISHED", endsAt: { lte: now } }, "past", cursor)
      : this.page({ ...registered, status: { in: ["PUBLISHED", "CANCELED"] }, endsAt: { gt: now } }, "start", cursor);
  }

  /**
   * その人が主催するイベントを、タブで分けて20件ずつ（機能定義書 05 4.1、F-40）。
   * 公開中は、開催中のものも含めて、まだ終わっていないもの。終わったもの（終わり＝今も含む）は終了
   */
  listOrganized(organizerId: bigint, tab: OrganizedTab, now: Date, cursor: Cursor | null): Promise<EventPage> {
    const { where, order } = ORGANIZED_TABS[tab];
    return this.page({ organizerId, ...where(now) }, order, cursor);
  }

  /** タブごとの件数を、1回の集計で数える（機能定義書 05 4.1。条件は ORGANIZED_TABS と同じ） */
  async countOrganized(organizerId: bigint, now: Date): Promise<Record<OrganizedTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<OrganizedTab, number>[]>`
      SELECT
        count(*) FILTER (WHERE status = 'DRAFT')::int AS draft,
        count(*) FILTER (WHERE status = 'PUBLISHED' AND ends_at > ${now})::int AS published,
        count(*) FILTER (WHERE status = 'CANCELED')::int AS canceled,
        count(*) FILTER (WHERE status = 'PUBLISHED' AND ends_at <= ${now})::int AS ended
      FROM events
      WHERE organizer_id = ${organizerId}`;
    return row;
  }

  /** 1件多く取り、続きがあるかを知る。並べ替えの値が同じものは ID の順にする */
  private async page(where: Prisma.EventWhereInput, order: EventOrder, cursor: Cursor | null): Promise<EventPage> {
    const sort = ORDERS[order];
    const rows = await this.prisma.event.findMany({
      where: cursor ? { AND: [where, sort.after(cursor)] } : where,
      include: WITH_RELATIONS,
      orderBy: sort.orderBy,
      take: PAGE_SIZE + 1,
    });
    if (rows.length <= PAGE_SIZE) return { rows, next: null };
    const shown = rows.slice(0, PAGE_SIZE);
    return { rows: shown, next: sort.cursorOf(shown[shown.length - 1]) };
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

  /** その人がアンケートを送ったイベントの ID。まとめて1回だけ調べる（機能定義書 08 7章） */
  async feedbackSentEventIds(userId: bigint, eventIds: bigint[]): Promise<Set<bigint>> {
    if (eventIds.length === 0) return new Set();
    const rows = await this.prisma.eventFeedback.findMany({
      where: { userId, eventId: { in: eventIds } },
      select: { eventId: true },
    });
    return new Set(rows.map((row) => row.eventId));
  }

  /**
   * タグの候補：その文字で始まり、公開中のイベントに使われているタグを、使われている数の多い順に10件（機能定義書 02 4.8）。
   * LIKE の % と _ は、文字として扱うようにエスケープする
   */
  async suggestTags(prefix: string): Promise<string[]> {
    const pattern = `${escapeLike(prefix)}%`;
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

type Order = {
  orderBy: Prisma.EventOrderByWithRelationInput[];
  /** 印の1件より後ろのもの（キーセットの条件） */
  after: (cursor: Cursor) => Prisma.EventWhereInput;
  cursorOf: (row: EventRow) => Cursor;
};

/** 日時の列で並べるときの、印より後ろの条件。向きが昇順なら「より大きい」、降順なら「より小さい」 */
function afterDate(column: "startsAt" | "createdAt", direction: "gt" | "lt") {
  return (cursor: Cursor): Prisma.EventWhereInput => {
    if (cursor.order === "popular") throw new Error("並べ替えと印の種類が合いません");
    return { OR: [{ [column]: { [direction]: cursor.at } }, { [column]: cursor.at, id: { [direction]: cursor.id } }] };
  };
}

/** 並べ替えごとの順番と、キーセットの値（機能定義書 03 4.3、4.4） */
const ORDERS: Record<EventOrder, Order> = {
  start: {
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    after: afterDate("startsAt", "gt"),
    cursorOf: (row) => ({ order: "start", at: row.startsAt, id: row.id }),
  },
  new: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    after: afterDate("createdAt", "lt"),
    cursorOf: (row) => ({ order: "new", at: row.createdAt, id: row.id }),
  },
  // 見ているあいだに参加者数が変わると、同じイベントが2回届くことがある。画面で1つにまとめる（データ設計 4.5）
  popular: {
    orderBy: [{ registeredCount: "desc" }, { id: "desc" }],
    after: (cursor) => {
      if (cursor.order !== "popular") throw new Error("並べ替えと印の種類が合いません");
      return {
        OR: [{ registeredCount: { lt: cursor.count } }, { registeredCount: cursor.count, id: { lt: cursor.id } }],
      };
    },
    cursorOf: (row) => ({ order: "popular", count: row.registeredCount, id: row.id }),
  },
  past: {
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    after: afterDate("startsAt", "lt"),
    cursorOf: (row) => ({ order: "past", at: row.startsAt, id: row.id }),
  },
};

/** 主催するイベントのタブ（機能定義書 05 4.1） */
export type OrganizedTab = "draft" | "published" | "canceled" | "ended";

/** タブごとの条件と順番。下書きは作った新しい順、公開中は開始の早い順、中止と終了は開始の新しい順 */
export const ORGANIZED_TABS: Record<OrganizedTab, { where: (now: Date) => Prisma.EventWhereInput; order: EventOrder }> = {
  draft: { where: () => ({ status: "DRAFT" }), order: "new" },
  published: { where: (now) => ({ status: "PUBLISHED", endsAt: { gt: now } }), order: "start" },
  canceled: { where: () => ({ status: "CANCELED" }), order: "past" },
  ended: { where: (now) => ({ status: "PUBLISHED", endsAt: { lte: now } }), order: "past" },
};

/**
 * 探す条件を、Prisma の where にする（データ設計 4.5）。
 * - キーワード：言葉ごとに「タイトルか説明に含む」を、すべての言葉で AND。Prisma の contains と mode: insensitive は
 *   ILIKE '%言葉%' になる。Prisma は言葉の中の % _ \ をそのまま渡すので、escapeLike で文字として扱わせる（観点表 01 SR-02）
 * - タグ：タグごとに「そのタグを持つ」を AND（すべてのタグを持つもの）
 * - カテゴリ：slug で比べる。知らない slug は、エラーにせず0件になる
 */
function searchConditions(prisma: PrismaService, s: EventSearch, now: Date): Prisma.EventWhereInput[] {
  const conditions: Prisma.EventWhereInput[] = s.words.map((word) => ({
    OR: [
      { title: { contains: escapeLike(word), mode: "insensitive" } },
      { description: { contains: escapeLike(word), mode: "insensitive" } },
    ],
  }));
  for (const name of s.tags) conditions.push({ tags: { some: { tag: { name } } } });
  if (s.category !== undefined) conditions.push({ category: { slug: s.category } });
  if (s.format !== undefined) conditions.push({ format: s.format });
  if (s.startsFrom) conditions.push({ startsAt: { gte: s.startsFrom } });
  if (s.startsBefore) conditions.push({ startsAt: { lt: s.startsBefore } });
  if (s.available) {
    // 列どうしを比べる（参加者数 < 定員）
    conditions.push({ registeredCount: { lt: prisma.event.fields.capacity }, deadlineAt: { gt: now } });
  }
  return conditions;
}

/** LIKE と ILIKE の % _ \ を、文字として扱うようにする（PostgreSQL の初めのエスケープ文字は \） */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** タグを、なければ作ってから、イベントにつなぐ。名前は正規化済みのものを渡す（データ設計 2.5） */
async function attachTags(tx: Prisma.TransactionClient, eventId: Event["id"], names: string[]): Promise<void> {
  if (names.length === 0) return;
  // 同時に同じタグを作っても、「重ならない」制約と skipDuplicates で1行だけになる
  await tx.tag.createMany({ data: names.map((name) => ({ name })), skipDuplicates: true });
  const tags = await tx.tag.findMany({ where: { name: { in: names } }, select: { id: true } });
  await tx.eventTag.createMany({ data: tags.map((tag) => ({ eventId, tagId: tag.id })) });
}
