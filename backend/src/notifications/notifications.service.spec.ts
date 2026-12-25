// 通知のサービス（docs/テスト設計/02_サービス.md 段階6 NS、docs/機能定義書/06_通知.md）。
// リポジトリ、リアルタイムの送り手、メールをまねにして、決まりだけを確かめる。
// データベースの読み書き（自分の通知だけを既読にする、二度送らない）は test/notifications.int-spec.ts で確かめる
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import type { Env } from "../common/env.js";
import type { MailService } from "./mail.service.js";
import type { NotificationsGateway } from "./notifications.gateway.js";
import type { NotificationRow, NotificationsRepository } from "./notifications.repository.js";
import { NotificationsService } from "./notifications.service.js";
import type { CreatedNotification } from "./notifications.sql.js";

const SECRET = "s".repeat(32);
const AT = new Date("2027-01-02T04:05:00.000Z");
const EVENT = {
  id: 12n,
  title: "今のタイトル",
  startsAt: new Date("2027-01-10T01:00:00.000Z"),
  endsAt: new Date("2027-01-10T03:00:00.000Z"),
  format: "ONLINE" as const,
  venue: null,
  onlineUrl: "https://meet.example.com/room",
};

function row(id: bigint, userId: bigint, type: NotificationRow["type"]): NotificationRow {
  return { id, userId, type, eventId: 12n, eventTitle: "React 入門", inquiry: null, readAt: null, createdAt: AT, actor: null };
}

let repo: {
  [K in "list" | "findByIds" | "unreadCount" | "unreadCounts" | "markRead" | "mailTargets" | "claimReminders"]: Mock<
    NotificationsRepository[K]
  >;
};
let gateway: { emitTo: Mock<NotificationsGateway["emitTo"]> };
let mail: { send: Mock<MailService["send"]> };
let service: NotificationsService;

function create(env: Partial<Env> = {}) {
  return new NotificationsService(
    repo as unknown as NotificationsRepository,
    gateway as unknown as NotificationsGateway,
    mail as unknown as MailService,
    { REMINDER_SECRET: SECRET, APP_URL: "http://localhost:5173", ...env } as Env,
  );
}

beforeEach(() => {
  repo = {
    list: vi.fn<NotificationsRepository["list"]>().mockResolvedValue({ rows: [], hasMore: false }),
    findByIds: vi.fn<NotificationsRepository["findByIds"]>().mockResolvedValue([]),
    unreadCount: vi.fn<NotificationsRepository["unreadCount"]>().mockResolvedValue(0),
    unreadCounts: vi.fn<NotificationsRepository["unreadCounts"]>().mockResolvedValue(new Map()),
    markRead: vi.fn<NotificationsRepository["markRead"]>().mockResolvedValue(undefined),
    mailTargets: vi.fn<NotificationsRepository["mailTargets"]>().mockResolvedValue([]),
    claimReminders: vi.fn<NotificationsRepository["claimReminders"]>().mockResolvedValue([]),
  };
  gateway = { emitTo: vi.fn<NotificationsGateway["emitTo"]>() };
  mail = { send: vi.fn<MailService["send"]>().mockResolvedValue(true) };
  service = create();
});

async function failure(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return { status: (error as ApiError).status, code: (error as ApiError).code };
}

describe("一覧と既読", () => {
  // NS-01
  it("通知を画面の形にする。続きがあれば、最後の1件から続きの印を作る", async () => {
    repo.list.mockResolvedValue({ rows: [{ ...row(10n, 1n, "NEW_REGISTRATION"), actor: { id: 5n, displayName: "鈴木一郎" } }], hasMore: true });
    const page = await service.list(1n, undefined);
    expect(page.items).toEqual([
      {
        id: "10",
        type: "NEW_REGISTRATION",
        event: { id: "12", title: "React 入門" },
        inquiry: null,
        actor: { id: "5", displayName: "鈴木一郎" },
        read: false,
        createdAt: AT.toISOString(),
      },
    ]);
    expect(page.nextCursor).toEqual(expect.any(String));
  });

  // NS-02
  it.each([["文字でない印", ["a", "b"]], ["読めない印", "abc"]])("%s は 400", async (_label, cursor) => {
    expect(await failure(service.list(1n, cursor))).toEqual({ status: 400, code: "BAD_REQUEST" });
  });

  // NS-03
  it.each<[string, unknown]>([
    ["本文がない", null],
    ["ids が配列でない", { ids: "10" }],
    ["数の ID", { ids: [10] }],
    ["0 で始まる ID", { ids: ["010"] }],
    ["101件", { ids: Array.from({ length: 101 }, (_, i) => String(i + 1)) }],
  ])("既読の頼みの形が違えば 400：%s", async (_label, body) => {
    expect(await failure(service.markRead(1n, body))).toEqual({ status: 400, code: "BAD_REQUEST" });
    expect(repo.markRead).not.toHaveBeenCalled();
  });

  // NS-04
  it("100件までなら、自分の ID で既読にし、新しい未読の数を返す", async () => {
    repo.unreadCount.mockResolvedValue(2);
    const ids = Array.from({ length: 100 }, (_, i) => String(i + 1));
    await expect(service.markRead(7n, { ids })).resolves.toEqual({ unreadCount: 2 });
    expect(repo.markRead).toHaveBeenCalledWith(7n, ids.map(BigInt), expect.any(Date));
  });
});

describe("リマインダーの合言葉", () => {
  // NS-05（AC-6-5）
  it.each<[string, unknown]>([
    ["なし", undefined],
    ["Bearer がない", SECRET],
    ["違う", `Bearer ${SECRET}x`],
    ["短い", "Bearer s"],
    ["空", "Bearer "],
  ])("合言葉が %s なら 401 で、相手を選ばない", async (_label, authorization) => {
    expect(await failure(service.sendReminders(authorization))).toEqual({ status: 401, code: "AUTH_REQUIRED" });
    expect(repo.claimReminders).not.toHaveBeenCalled();
  });

  // NS-06
  it("サーバーに合言葉を設定していなければ、どんな値でも 401", async () => {
    service = create({ REMINDER_SECRET: undefined });
    expect(await failure(service.sendReminders("Bearer undefined"))).toEqual({ status: 401, code: "AUTH_REQUIRED" });
  });

  // NS-07
  it("合言葉が合えば、選んだ相手の数を返す", async () => {
    repo.claimReminders.mockResolvedValue([{ id: 1n, userId: 3n, eventId: 12n, type: "REMINDER" }]);
    await expect(service.sendReminders(`Bearer ${SECRET}`)).resolves.toEqual({ sent: 1 });
  });
});

describe("COMMIT のあとに送る", () => {
  const created: CreatedNotification[] = [
    { id: 1n, userId: 3n, eventId: 12n, type: "REGISTRATION_CONFIRMED" },
    { id: 2n, userId: 9n, eventId: 12n, type: "NEW_REGISTRATION" },
  ];

  beforeEach(() => {
    repo.findByIds.mockImplementation((ids) =>
      Promise.resolve(
        [row(1n, 3n, "REGISTRATION_CONFIRMED"), row(2n, 9n, "NEW_REGISTRATION")].filter((r) => ids.includes(r.id)),
      ),
    );
    repo.unreadCounts.mockResolvedValue(new Map([[3n, 1], [9n, 4]]));
    repo.mailTargets.mockResolvedValue([{ userId: 3n, email: "user@example.com", event: EVENT }]);
  });

  // NS-08（AC-6-1）
  it("受け取る人ごとに、通知と新しい未読の数を送る", async () => {
    await service.deliver(created);
    expect(gateway.emitTo).toHaveBeenCalledWith(3n, expect.objectContaining({ unreadCount: 1 }));
    expect(gateway.emitTo).toHaveBeenCalledWith(9n, expect.objectContaining({ unreadCount: 4 }));
  });

  // NS-09 メールは決めた種類だけ（新しい申し込みはメールにしない）
  it("メールを送る種類だけ、通知を作ったときのタイトルで送る", async () => {
    expect(await service.deliver(created)).toBe(0);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "user@example.com", userId: 3n, subject: "【参加確定】React 入門" }),
    );
  });

  // NS-11（要件定義書 5.5）
  it("送れなくても投げず、送れなかったメールの数を返す", async () => {
    mail.send.mockResolvedValue(false);
    await expect(service.deliver(created)).resolves.toBe(1);
    repo.findByIds.mockRejectedValue(new Error("データベースが止まった"));
    await expect(service.deliver(created)).resolves.toBe(1);
  });

  // NS-12
  it("通知がなければ、何も読まない", async () => {
    await expect(service.deliver([])).resolves.toBe(0);
    expect(repo.findByIds).not.toHaveBeenCalled();
  });

  // NS-13（機能定義書 08 4.2）
  it("お知らせのメールには、渡された題と本文を書く。渡されなければ送らない", async () => {
    repo.findByIds.mockResolvedValue([row(1n, 3n, "ANNOUNCEMENT")]);
    const list: CreatedNotification[] = [{ id: 1n, userId: 3n, eventId: 12n, type: "ANNOUNCEMENT" }];
    expect(await service.deliver(list, { title: "持ち物", body: "PC" })).toBe(0);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ subject: "【お知らせ】React 入門：持ち物" }));
    mail.send.mockClear();
    expect(await service.deliver(list)).toBe(1);
    expect(mail.send).not.toHaveBeenCalled();
  });

  // NS-14（機能定義書 08 4.3）
  it("問い合わせの返信は、アプリの通知だけ。イベントの代わりに問い合わせの題を付ける", async () => {
    repo.findByIds.mockResolvedValue([
      { ...row(1n, 3n, "INQUIRY_REPLIED"), eventId: null, eventTitle: null, inquiry: { id: 7n, subject: "表示されない" } },
    ]);
    await service.deliver([{ id: 1n, userId: 3n, eventId: null, type: "INQUIRY_REPLIED" }]);
    expect(gateway.emitTo).toHaveBeenCalledWith(
      3n,
      expect.objectContaining({
        notification: expect.objectContaining({ event: null, inquiry: { id: "7", subject: "表示されない" }, actor: null }),
      }),
    );
    expect(mail.send).not.toHaveBeenCalled();
  });
});
