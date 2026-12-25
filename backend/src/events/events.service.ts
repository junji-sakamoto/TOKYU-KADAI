import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { UsersRepository } from "../users/users.repository.js";
import { type Availability, computeAvailability } from "./availability.js";
import { encodeCursor, readCursor } from "./cursor.js";
import { type FeedbackState, feedbackState, isAcceptingMessages } from "./feedback-state.js";
import { parseSearch } from "./search.js";
import {
  CAPACITY_TOO_SMALL,
  NOT_OPEN,
  type Category,
  type EventPage,
  type EventRow,
  EventsRepository,
  HAS_REGISTRATIONS,
  ORGANIZED_TABS,
  type OrganizedTab,
} from "./events.repository.js";
import { checkWhole, createEventSchema, type EventData, normalizeTag, updateEventSchema } from "./events.schemas.js";

/** 返すイベントの形（docs/機能定義書/02_イベント.md 7章。一覧と詳細で同じ。ID は文字列） */
export type EventView = {
  id: string;
  title: string;
  description: string;
  category: { id: number; slug: string; name: string };
  tags: string[];
  organizer: { id: string; displayName: string };
  status: "DRAFT" | "PUBLISHED" | "CANCELED";
  availability: Availability;
  startsAt: string;
  endsAt: string;
  deadlineAt: string;
  format: "VENUE" | "ONLINE";
  venue: string | null;
  onlineUrl: string | null;
  capacity: number;
  registeredCount: number;
  remainingSeats: number;
  isOrganizer: boolean;
  isRegistered: boolean;
  createdAt: string;
  /** 質問の数、お知らせを送れるか、アンケートの状態（機能定義書 08 7章） */
  questionCount: number;
  canAnnounce: boolean;
  feedback: FeedbackState;
};

export type EventListView = { items: EventView[]; nextCursor: string | null };

/** 主催するイベントの一覧。タブごとの件数も付ける（機能定義書 05 7章） */
export type OrganizedListView = EventListView & { counts: Record<OrganizedTab, number> };

export type CategoryView = { id: number; slug: string; name: string };

/** 一覧で返す説明の長さ（転送の量を減らす。機能定義書 02 7章） */
const LIST_DESCRIPTION_LENGTH = 200;

const NOT_FOUND = () => new ApiError(404, "NOT_FOUND", "見つかりません");

/** 変わったら、申し込み中の人に「変更」を知らせる項目（機能定義書 06 4.4） */
const NOTIFIED_FIELDS: readonly (keyof EventData)[] = ["startsAt", "endsAt", "format", "venue", "onlineUrl"];

/** イベント（F-10〜F-18）、カテゴリ、タグ、ほかの人が主催するイベントの一覧（F-05。観点表 02 EVS） */
@Injectable()
export class EventsService {
  constructor(
    private readonly events: EventsRepository,
    private readonly users: UsersRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async categories(): Promise<CategoryView[]> {
    const rows: Category[] = await this.events.categories();
    return rows.map(({ id, slug, name }) => ({ id, slug, name }));
  }

  /** タグの候補。入力も同じ形に正規化してから探す（観点表 03 EA-14） */
  async suggestTags(prefix: unknown): Promise<string[]> {
    if (typeof prefix !== "string" && prefix !== undefined) {
      throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
    }
    const normalized = normalizeTag(prefix ?? "");
    // タグは20文字までなので、それより長い入力に当てはまるものはない
    if ([...normalized].length > 20) return [];
    return this.events.suggestTags(normalized);
  }

  /** F-10 イベントを作る。作った人を主催者にする（送られてきた主催者の ID は使わない。EVS-01） */
  async create(userId: bigint, body: unknown): Promise<EventView> {
    const { publish, ...fields } = parseBody(createEventSchema, body);
    const now = new Date();
    // 開始が今より後であることは、作るときと公開するときに確かめる（EVS-02）
    if (fields.startsAt.getTime() <= now.getTime()) throw startsAtError("開始の日時は、今より後にしてください");
    const data = checkWhole(fields);
    await this.requireCategory(data.categoryId);
    const id = await this.events.create({
      ...data,
      organizerId: userId,
      status: publish ? "PUBLISHED" : "DRAFT",
      publishedAt: publish ? now : null,
    });
    return this.get(userId, id);
  }

  /** F-12 詳細。下書きは主催者だけ。ほかの人には「見つかりません」と同じ返事にする（EVS-05） */
  async get(viewerId: bigint, id: bigint): Promise<EventView> {
    const row = await this.findVisible(viewerId, id);
    const now = new Date();
    const mine = await this.mine(viewerId, [row], now);
    return toView(row, viewerId, mine, now, true);
  }

  /**
   * F-11 一覧と、F-20〜F-23 探す。公開中のものを、条件で絞って20件ずつ（機能定義書 03）。
   * 条件がなければ、まだ終わっていないものを開始の早い順に（段階2と同じ）
   */
  async list(viewerId: bigint, query: Record<string, unknown>): Promise<EventListView> {
    const search = parseSearch(query);
    const cursor = readCursor(query.cursor, search.order);
    const now = new Date();
    return this.toListView(viewerId, await this.events.listPublished(now, search, cursor), now);
  }

  /** F-05 その人が主催する、これから開催の公開中のイベント。いない人は 404 */
  async listByOrganizer(viewerId: bigint, organizerId: bigint, cursor: unknown): Promise<EventListView> {
    const decoded = readCursor(cursor, "start");
    if (!(await this.users.findById(organizerId))) throw NOT_FOUND();
    const now = new Date();
    return this.toListView(viewerId, await this.events.listPublishedByOrganizer(organizerId, now, decoded), now);
  }

  /**
   * F-34 自分の参加予定（機能定義書 04 4.3）。tab がなければ「これから」。
   * 窓口は registrations.controller.ts。一覧の形にする所（toListView）を使い回すため、ここに置く
   */
  async listRegistered(viewerId: bigint, tab: unknown, cursor: unknown): Promise<EventListView> {
    if (tab !== undefined && tab !== "upcoming" && tab !== "past") {
      throw new ApiError(400, "BAD_REQUEST", "参加予定の時期が正しくありません");
    }
    const past = tab === "past";
    const decoded = readCursor(cursor, past ? "past" : "start");
    const now = new Date();
    return this.toListView(viewerId, await this.events.listRegistered(viewerId, past, now, decoded), now);
  }

  /**
   * F-40 主催するイベント（機能定義書 05 4.1）。tab がなければ「公開中」。タブごとの件数も返す。
   * 窓口は organizer.controller.ts。一覧の形にする所（toListView）を使い回すため、ここに置く
   */
  async listOrganized(viewerId: bigint, tab: unknown, cursor: unknown): Promise<OrganizedListView> {
    if (tab !== undefined && !(typeof tab === "string" && Object.hasOwn(ORGANIZED_TABS, tab))) {
      throw new ApiError(400, "BAD_REQUEST", "イベントの状態が正しくありません");
    }
    const which = (tab as OrganizedTab | undefined) ?? "published";
    const decoded = readCursor(cursor, ORGANIZED_TABS[which].order);
    const now = new Date();
    const [page, counts] = await Promise.all([
      this.events.listOrganized(viewerId, which, now, decoded),
      this.events.countOrganized(viewerId, now),
    ]);
    return { ...(await this.toListView(viewerId, page, now)), counts };
  }

  /**
   * F-13 イベントを直す。主催者だけ。中止のイベントと、始まったあとの公開中のイベントは直せない。
   * 下書きは、開始が過ぎていても直せる（直してから公開するため）。
   * 送られてきた項目だけを変え、チェックは変えたあとの全体に対して行う（EVS-08〜EVS-11）
   */
  async update(viewerId: bigint, id: bigint, body: unknown): Promise<EventView> {
    const row = await this.findOwn(viewerId, id);
    const now = new Date();
    const started = row.startsAt.getTime() <= now.getTime();
    if (row.status === "CANCELED" || (row.status === "PUBLISHED" && started)) throw notOpenError();
    const patch = parseBody(updateEventSchema, body);

    // 締め切りを空にしていたイベント（締め切り＝開始）は、開始を変えたら締め切りも合わせる
    const deadlineFollowsStart = row.deadlineAt.getTime() === row.startsAt.getTime();
    const merged = checkWhole({
      title: patch.title ?? row.title,
      description: patch.description ?? row.description,
      categoryId: patch.categoryId ?? row.categoryId,
      tags: patch.tags ?? row.tags.map((t) => t.tag.name),
      startsAt: patch.startsAt ?? row.startsAt,
      endsAt: patch.endsAt ?? row.endsAt,
      deadlineAt: patch.deadlineAt !== undefined ? patch.deadlineAt : deadlineFollowsStart ? null : row.deadlineAt,
      format: patch.format ?? row.format,
      venue: patch.venue !== undefined ? patch.venue : row.venue,
      onlineUrl: patch.onlineUrl !== undefined ? patch.onlineUrl : row.onlineUrl,
      capacity: patch.capacity ?? row.capacity,
    });

    const startsAtChanged = merged.startsAt.getTime() !== row.startsAt.getTime();
    // 公開中のイベントの開始の日時を変えるときも、今より後であること（下書きは公開するときに確かめる。EVS-10）
    if (row.status === "PUBLISHED" && startsAtChanged && merged.startsAt.getTime() <= now.getTime()) {
      throw startsAtError("開始の日時は、今より後にしてください");
    }
    if (patch.categoryId !== undefined) await this.requireCategory(merged.categoryId);
    if (merged.capacity < row.registeredCount) throw capacityError(row.registeredCount);

    const changed = changedFields(row, merged);
    // 公開中で、日時・開催形式・会場・URL のどれかが変わったら、申し込み中の人に知らせる。
    // タイトルや説明、定員、締め切りだけの変更では知らせない（機能定義書 06 4.4）
    const notifyRegistrants = row.status === "PUBLISHED" && NOTIFIED_FIELDS.some((key) => key in changed);
    const result = await this.events.update(id, changed, { startsAtChanged, notifyRegistrants, now });
    // 確かめたあとに中止・開始されたときは、条件付きの UPDATE が止める
    if (result === NOT_OPEN) throw notOpenError();
    // 確かめたあとに申し込みが増えたときも、条件付きの UPDATE が止める
    if (result === CAPACITY_TOO_SMALL) {
      const latest = await this.events.findById(id);
      throw capacityError(latest?.registeredCount ?? row.registeredCount);
    }
    // 通知とメールは、COMMIT のあとに返事を待たずに送る（送れなくても、直したことは取り消さない）
    void this.notifications.deliver(result.notifications);
    return this.get(viewerId, id);
  }

  /** F-18 下書きを公開する。下書きのときだけ。開始が過ぎていたら 400（EVS-12） */
  async publish(viewerId: bigint, id: bigint): Promise<EventView> {
    const row = await this.findOwn(viewerId, id);
    if (row.status !== "DRAFT") throw new ApiError(409, "EVENT_NOT_OPEN", "下書きのときだけ公開できます");
    const now = new Date();
    if (row.startsAt.getTime() <= now.getTime()) throw startsAtError("開始の日時を直してから公開してください");
    if (!(await this.events.publish(id, now))) {
      throw new ApiError(409, "EVENT_NOT_OPEN", "下書きのときだけ公開できます");
    }
    return this.get(viewerId, id);
  }

  /** F-14 中止する。公開中で、まだ始まっていないときだけ。元には戻せない（EVS-13） */
  async cancel(viewerId: bigint, id: bigint): Promise<EventView> {
    await this.findOwn(viewerId, id);
    // 状態と開始の日時の条件は、UPDATE の条件で確かめる（読んだあとに始まった場合も断る）
    const notifications = await this.events.cancel(id, new Date());
    if (notifications === null) {
      throw new ApiError(409, "EVENT_NOT_OPEN", "開始の前の、公開中のイベントだけを中止できます");
    }
    // 申し込み中の人への通知とメールは、COMMIT のあとに返事を待たずに送る（機能定義書 02 4.6）
    void this.notifications.deliver(notifications);
    return this.get(viewerId, id);
  }

  /** F-15 消す。申し込み中の人が0人のときだけ（EVS-14） */
  async remove(viewerId: bigint, id: bigint): Promise<void> {
    await this.findOwn(viewerId, id);
    if ((await this.events.delete(id)) === HAS_REGISTRATIONS) {
      throw new ApiError(409, "HAS_REGISTRATIONS", "申し込みがあるので削除できません。中止にしてください");
    }
  }

  /** その人が、そのイベントに申し込み中か */
  async isRegistered(userId: bigint, eventId: bigint): Promise<boolean> {
    return (await this.events.registeredEventIds(userId, [eventId])).has(eventId);
  }

  /** 見てよいイベント。ない、またはほかの人の下書きなら 404。やり取り（質問、お知らせ、アンケート）でも使う */
  async findVisible(viewerId: bigint, id: bigint): Promise<EventRow> {
    const row = await this.events.findById(id);
    if (!row || (row.status === "DRAFT" && row.organizerId !== viewerId)) throw NOT_FOUND();
    return row;
  }

  /**
   * 主催者だけの操作。ほかの人には 403（下書きは、あること自体を知らせないため 404。EVS-07）。
   * 主催者の画面（organizer/）でも同じ決まりで断るため、外からも使えるようにする（機能定義書 05 2章）
   */
  async findOwn(viewerId: bigint, id: bigint): Promise<EventRow> {
    const row = await this.findVisible(viewerId, id);
    if (row.organizerId !== viewerId) throw new ApiError(403, "FORBIDDEN", "この操作は主催者だけができます");
    return row;
  }

  private async requireCategory(categoryId: number): Promise<void> {
    if (!(await this.events.categoryExists(categoryId))) {
      throw new ApiError(400, "VALIDATION_FAILED", "入力に問題があります", { categoryId: ["カテゴリを選んでください"] });
    }
  }

  /**
   * 申し込み中のものと、アンケートを送ったものを調べる。どちらも、まとめて1回だけ（N+1 を避ける）。
   * アンケートは、申し込み中で終わったものがあるときだけ調べる
   */
  private async mine(viewerId: bigint, rows: EventRow[], now: Date): Promise<Mine> {
    const registered = await this.events.registeredEventIds(viewerId, rows.map((row) => row.id));
    const ended = rows.filter((row) => registered.has(row.id) && row.endsAt.getTime() <= now.getTime());
    const feedbackSent = ended.length > 0 ? await this.events.feedbackSentEventIds(viewerId, ended.map((row) => row.id)) : new Set<bigint>();
    return { registered, feedbackSent };
  }

  /** 一覧の形にする */
  private async toListView(viewerId: bigint, page: EventPage, now: Date): Promise<EventListView> {
    const mine = await this.mine(viewerId, page.rows, now);
    return {
      items: page.rows.map((row) => toView(row, viewerId, mine, now, false)),
      nextCursor: page.next ? encodeCursor(page.next) : null,
    };
  }
}

/** 見ている人が申し込み中のイベントと、アンケートを送ったイベントの ID */
type Mine = { registered: Set<bigint>; feedbackSent: Set<bigint> };

function startsAtError(message: string): ApiError {
  return new ApiError(400, "VALIDATION_FAILED", "入力に問題があります", { startsAt: [message] });
}

function capacityError(registeredCount: number): ApiError {
  const message = `定員は、今の参加者数（${registeredCount}人）より少なくできません`;
  return new ApiError(409, "CAPACITY_TOO_SMALL", message, { capacity: [message] });
}

function notOpenError(): ApiError {
  return new ApiError(409, "EVENT_NOT_OPEN", "開始したイベント、中止したイベントは直せません");
}

/** 今の値と違う項目だけを取り出す（変えていない項目は UPDATE に入れない） */
function changedFields(row: EventRow, next: EventData): Partial<EventData> {
  const changed: Partial<EventData> = {};
  const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
  const current: EventData = {
    title: row.title,
    description: row.description,
    categoryId: row.categoryId,
    tags: row.tags.map((t) => t.tag.name),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    deadlineAt: row.deadlineAt,
    format: row.format,
    venue: row.venue,
    onlineUrl: row.onlineUrl,
    capacity: row.capacity,
  };
  for (const key of Object.keys(next) as (keyof EventData)[]) {
    if (key === "tags") {
      if ([...next.tags].sort().join("\n") !== [...current.tags].sort().join("\n")) changed.tags = next.tags;
    } else if (!same(next[key], current[key])) {
      (changed as Record<string, unknown>)[key] = next[key];
    }
  }
  return changed;
}

/**
 * 返す形にする。参加用の URL は、申し込み中の人と主催者にだけ返す（画面で隠すだけにしない。EVS-06）。
 * 説明は文字のまま返す（HTML として変えない。AC-2-10）
 */
function toView(row: EventRow, viewerId: bigint, mine: Mine, now: Date, full: boolean): EventView {
  const isOrganizer = row.organizerId === viewerId;
  const isRegistered = mine.registered.has(row.id);
  return {
    id: String(row.id),
    title: row.title,
    description: full ? row.description : [...row.description].slice(0, LIST_DESCRIPTION_LENGTH).join(""),
    category: { id: row.category.id, slug: row.category.slug, name: row.category.name },
    tags: row.tags.map((t) => t.tag.name),
    organizer: { id: String(row.organizer.id), displayName: row.organizer.displayName },
    status: row.status,
    availability: computeAvailability(row, now),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    deadlineAt: row.deadlineAt.toISOString(),
    format: row.format,
    venue: row.venue,
    onlineUrl: isOrganizer || isRegistered ? row.onlineUrl : null,
    capacity: row.capacity,
    registeredCount: row.registeredCount,
    remainingSeats: row.capacity - row.registeredCount,
    isOrganizer,
    isRegistered,
    createdAt: row.createdAt.toISOString(),
    questionCount: row._count.questions,
    canAnnounce: isOrganizer && isAcceptingMessages(row, now),
    feedback: feedbackState(row, { isOrganizer, isRegistered, sent: mine.feedbackSent.has(row.id) }, now),
  };
}
