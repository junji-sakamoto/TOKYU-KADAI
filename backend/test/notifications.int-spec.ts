// 通知の窓口とリアルタイムの通知（docs/テスト設計/03_窓口.md 段階6 NA、docs/機能定義書/06_通知.md、受け入れ条件 AC-6-1〜AC-6-6）。
// 通知とメールは、もとの操作の返事を待たずに送るので、届くまで vi.waitFor で待つ
import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsGateway } from "../src/notifications/notifications.gateway.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent } from "./support/events.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

/** テストの見本の合言葉（本物ではない） */
const SECRET = "test-reminder-secret-0123456789abcdef";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;
let baseUrl: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  t = await createTestApp({ env: { REMINDER_SECRET: SECRET, APP_URL: "http://localhost:5173" } });
  // リアルタイムの接続を確かめるため、番地を決めて待ち受ける（0 なら空いている番地）
  await t.app.listen(0, "127.0.0.1");
  baseUrl = `http://127.0.0.1:${String((t.app.getHttpServer().address() as AddressInfo).port)}`;
  prisma = new PrismaService();
});
afterAll(async () => {
  await t.app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.disconnect();
});

type Account = { cookie: string; id: string; email: string };

async function signup(email: string, displayName = "太郎"): Promise<Account> {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  expect(response.status).toBe(201);
  return { cookie: cookieHeader(response), id: response.body.id as string, email };
}

const get = (who: Account, path: string) => request(t.server).get(path).set("Cookie", who.cookie);
const send = (who: Account, method: "post" | "patch" | "delete", path: string, body?: object) =>
  request(t.server)[method](path).set("Origin", TEST_ORIGIN).set("Cookie", who.cookie).send(body);
const register = (who: Account, id: string) => send(who, "post", `/api/events/${id}/registration`);
const reminders = (authorization?: string) => {
  const r = request(t.server).post("/api/internal/reminders");
  return authorization === undefined ? r : r.set("Authorization", authorization);
};

/** 窓口でイベントを作る。開始は2日後（リマインダーの範囲の外） */
async function createEvent(who: Account, overrides: Record<string, unknown> = {}): Promise<string> {
  const startsAt = hoursFromNow(48);
  const response = await send(who, "post", "/api/events", {
    title: "React 入門ハンズオン",
    description: "説明",
    categoryId: 1,
    tags: [],
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
    deadlineAt: null,
    format: "ONLINE",
    venue: null,
    onlineUrl: "https://meet.example.com/room",
    capacity: 30,
    publish: true,
    ...overrides,
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

type Item = { id: string; type: string; event: { id: string; title: string }; actor: { displayName: string } | null; read: boolean };

async function items(who: Account): Promise<Item[]> {
  const response = await get(who, "/api/notifications");
  expect(response.status).toBe(200);
  return response.body.items as Item[];
}

const unread = async (who: Account) => (await get(who, "/api/notifications/unread-count")).body.unreadCount as number;

/** 通知が届くまで待つ（返事を待たずに送るため） */
const waitForTypes = (who: Account, expected: string[]) =>
  vi.waitFor(async () => expect((await items(who)).map((n) => n.type)).toEqual(expected), { timeout: 3000 });

/** ログの中のメールの行 */
const mailLines = () => t.logger.lines.filter((line) => line.includes("メール"));

describe("申し込みとキャンセルの通知", () => {
  // NA-01（AC-6-1 の通知の行）
  it("申し込むと、本人に「参加の確定」、主催者に「新しい申し込み」（申し込んだ人の名前つき）が届く", async () => {
    const organizer = await signup("org@example.com", "主催者");
    const user = await signup("user@example.com", "鈴木一郎");
    const id = await createEvent(organizer);
    expect((await register(user, id)).status).toBe(201);

    await waitForTypes(user, ["REGISTRATION_CONFIRMED"]);
    await waitForTypes(organizer, ["NEW_REGISTRATION"]);
    const [n] = await items(organizer);
    expect(n).toMatchObject({ event: { id, title: "React 入門ハンズオン" }, actor: { displayName: "鈴木一郎" }, read: false });
    expect((await items(user))[0].actor).toBeNull();
    expect(await unread(organizer)).toBe(1);
  });

  // NA-02
  it("キャンセルすると、主催者に「キャンセル」が届く。メールは送らない", async () => {
    const organizer = await signup("org@example.com", "主催者");
    const user = await signup("user@example.com", "鈴木一郎");
    // ほかのテストのメールのログと見分けるため、このテストだけのタイトルにする
    const title = "キャンセルの確かめ";
    const id = await createEvent(organizer, { title });
    await register(user, id);
    await waitForTypes(organizer, ["NEW_REGISTRATION"]);
    const mine = () => mailLines().filter((line) => line.includes(title));
    // 参加の確定のメールが出終わってから数える
    await vi.waitFor(() => expect(mine()).toHaveLength(1));
    expect((await send(user, "delete", `/api/events/${id}/registration`)).status).toBe(200);
    await waitForTypes(organizer, ["REGISTRATION_CANCELED", "NEW_REGISTRATION"]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mine()).toHaveLength(1);
  });

  // NA-03 メールのログ（宛先のメールアドレスは出さない）
  it("参加の確定のメールは、件名とユーザーの ID をログに出し、メールアドレスは出さない", async () => {
    const organizer = await signup("org@example.com");
    const user = await signup("mail-user@example.com");
    const id = await createEvent(organizer);
    await register(user, id);
    await vi.waitFor(() =>
      expect(mailLines().some((line) => line.includes(`ユーザー ${user.id} へ「【参加確定】React 入門ハンズオン」`))).toBe(true),
    );
    expect(t.logger.lines.some((line) => line.includes("mail-user@example.com"))).toBe(false);
  });
});

describe("中止と変更の通知", () => {
  // NA-04（AC-6-3）
  it("中止すると、申し込み中の人全員に届く。キャンセルした人と主催者には届かない", async () => {
    const organizer = await signup("org@example.com");
    const a = await signup("a@example.com");
    const b = await signup("b@example.com");
    const gone = await signup("gone@example.com");
    const id = await createEvent(organizer);
    for (const who of [a, b, gone]) await register(who, id);
    await send(gone, "delete", `/api/events/${id}/registration`);
    expect((await send(organizer, "post", `/api/events/${id}/cancel`)).status).toBe(200);

    await waitForTypes(a, ["EVENT_CANCELED", "REGISTRATION_CONFIRMED"]);
    await waitForTypes(b, ["EVENT_CANCELED", "REGISTRATION_CONFIRMED"]);
    expect((await items(gone)).map((n) => n.type)).toEqual(["REGISTRATION_CONFIRMED"]);
    expect((await items(organizer)).map((n) => n.type)).not.toContain("EVENT_CANCELED");
    await vi.waitFor(() => expect(mailLines().filter((line) => line.includes("【中止】"))).toHaveLength(2));
  });

  // NA-05（AC-6-3）
  it("日時を変えると「変更」が届き、タイトルだけの変更では届かない", async () => {
    const organizer = await signup("org@example.com");
    const user = await signup("user@example.com");
    const id = await createEvent(organizer);
    await register(user, id);
    await waitForTypes(user, ["REGISTRATION_CONFIRMED"]);

    expect((await send(organizer, "patch", `/api/events/${id}`, { title: "新しい題" })).status).toBe(200);
    const ends = hoursFromNow(51).toISOString();
    expect((await send(organizer, "patch", `/api/events/${id}`, { endsAt: ends })).status).toBe(200);
    await waitForTypes(user, ["EVENT_UPDATED", "REGISTRATION_CONFIRMED"]);
    // 通知には、作ったときのタイトルが入る
    expect((await items(user))[0].event.title).toBe("新しい題");
    await vi.waitFor(() => expect(mailLines().some((line) => line.includes("【変更】新しい題の日時・会場が変わりました"))).toBe(true));
  });
});

describe("一覧と既読", () => {
  // NA-06（AC-6-2）
  it("既読にすると未読の数が減る。ほかの人の通知の ID が混ざっていても、それは変えない", async () => {
    const organizer = await signup("org@example.com");
    const user = await signup("user@example.com");
    const id = await createEvent(organizer);
    await register(user, id);
    await waitForTypes(organizer, ["NEW_REGISTRATION"]);
    await waitForTypes(user, ["REGISTRATION_CONFIRMED"]);
    const mine = (await items(user))[0].id;
    const others = (await items(organizer))[0].id;

    const response = await send(user, "post", "/api/notifications/read", { ids: [mine, others] });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ unreadCount: 0 });
    expect((await items(user))[0].read).toBe(true);
    // 主催者の通知は未読のまま
    expect(await unread(organizer)).toBe(1);
  });

  // NA-07
  it.each([
    ["ids がない", {}],
    ["ids が配列でない", { ids: "1" }],
    ["ID の形が違う", { ids: ["abc"] }],
    ["101件", { ids: Array.from({ length: 101 }, (_, i) => String(i + 1)) }],
  ])("既読の頼みの形が違えば 400：%s", async (_label, body) => {
    const user = await signup("user@example.com");
    expect((await send(user, "post", "/api/notifications/read", body)).status).toBe(400);
  });

  // NA-08 権限：ログインしていなければ断られる
  it.each([
    ["一覧", () => request(t.server).get("/api/notifications")],
    ["未読の数", () => request(t.server).get("/api/notifications/unread-count")],
    ["既読", () => request(t.server).post("/api/notifications/read").set("Origin", TEST_ORIGIN).send({ ids: [] })],
  ])("ログインしていないと %s は 401", async (_label, call) => {
    const response = await call();
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  // NA-09
  it("新しい順に20件ずつ返し、続きの印で残りを読む。読めない印は 400", async () => {
    const user = await signup("user@example.com");
    const organizer = await signup("org@example.com");
    const eventId = BigInt(await createEvent(organizer));
    await prisma.notification.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({
        userId: BigInt(user.id),
        eventId,
        type: "REMINDER" as const,
        eventTitle: `第${String(i + 1)}回`,
        createdAt: new Date(Date.UTC(2027, 0, 1, 0, i)),
      })),
    });
    const first = await get(user, "/api/notifications");
    expect(first.body.items).toHaveLength(20);
    expect(first.body.items[0].event.title).toBe("第21回");
    const second = await get(user, `/api/notifications?cursor=${String(first.body.nextCursor)}`);
    expect(second.body.items.map((n: Item) => n.event.title)).toEqual(["第1回"]);
    expect(second.body.nextCursor).toBeNull();
    expect((await get(user, "/api/notifications?cursor=xyz")).status).toBe(400);
  });
});

describe("リマインダーの窓口", () => {
  async function setup() {
    const organizer = await signup("org@example.com");
    const user = await signup("user@example.com");
    const soon = await createEvent(organizer, {
      startsAt: hoursFromNow(23).toISOString(),
      endsAt: hoursFromNow(25).toISOString(),
    });
    const later = await createEvent(organizer, { title: "まだ先" });
    await register(user, soon);
    await register(user, later);
    // 始まったイベント（窓口からは作れないので直接入れる）
    const started = await insertEvent(prisma, BigInt(organizer.id), { startsAt: hoursFromNow(-1), title: "開始済み" });
    await prisma.registration.create({
      data: { eventId: started, userId: BigInt(user.id), status: "REGISTERED", registeredAt: new Date() },
    });
    return { user, soon };
  }

  // NA-10（AC-6-5）
  it.each([
    ["合言葉なし", undefined],
    ["違う合言葉", `Bearer ${SECRET}x`],
    ["Bearer がない", SECRET],
  ])("%s なら 401 で、何も送らない", async (_label, authorization) => {
    await setup();
    const response = await reminders(authorization);
    expect(response.status).toBe(401);
    expect(await prisma.registration.count({ where: { reminderSentAt: { not: null } } })).toBe(0);
  });

  // NA-11（AC-6-4）
  it("24時間以内に始まるイベントの参加者にだけ送り、2回呼んでも二度送らない", async () => {
    const { user, soon } = await setup();
    const first = await reminders(`Bearer ${SECRET}`);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ sent: 1 });
    expect((await reminders(`Bearer ${SECRET}`)).body).toEqual({ sent: 0 });

    const reminderItems = (await items(user)).filter((n) => n.type === "REMINDER");
    expect(reminderItems.map((n) => n.event.id)).toEqual([soon]);
    await vi.waitFor(() => expect(mailLines().filter((line) => line.includes("【明日開催】"))).toHaveLength(1));
  });

  // NA-12（AC-6-4。同時に2回）
  it("同時に2回呼ばれても、1回だけ送る", async () => {
    await setup();
    const [a, b] = await Promise.all([reminders(`Bearer ${SECRET}`), reminders(`Bearer ${SECRET}`)]);
    expect(a.body.sent + b.body.sent).toBe(1);
    expect(await prisma.notification.count({ where: { type: "REMINDER" } })).toBe(1);
  });

  // NA-13（データ設計 4.4）
  it("送ったあとに開始の日時を変えたら、新しい日時でもう一度送る", async () => {
    const organizer = await signup("org@example.com");
    const user = await signup("user@example.com");
    const id = await createEvent(organizer, { startsAt: hoursFromNow(10).toISOString(), endsAt: hoursFromNow(12).toISOString() });
    await register(user, id);
    expect((await reminders(`Bearer ${SECRET}`)).body).toEqual({ sent: 1 });
    await send(organizer, "patch", `/api/events/${id}`, {
      startsAt: hoursFromNow(20).toISOString(),
      endsAt: hoursFromNow(22).toISOString(),
    });
    expect((await reminders(`Bearer ${SECRET}`)).body).toEqual({ sent: 1 });
  });

  // NA-14 合言葉を設定していなければ、いつも断る
  it("合言葉を設定していないサーバーは、どの頼みも 401", async () => {
    const other = await createTestApp({ env: { REMINDER_SECRET: undefined } });
    try {
      expect((await request(other.server).post("/api/internal/reminders").set("Authorization", "Bearer ")).status).toBe(401);
      expect((await request(other.server).post("/api/internal/reminders").set("Authorization", `Bearer ${SECRET}`)).status).toBe(401);
    } finally {
      await other.app.close();
    }
  });
});

describe("リアルタイムの通知", () => {
  function connect(cookie?: string, url = baseUrl): Socket {
    const socket = io(url, {
      transports: ["websocket"],
      reconnection: false,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(socket);
    return socket;
  }

  const connected = (socket: Socket) =>
    new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("connect_error", (error) => reject(error));
    });

  // NA-15（AC-6-1）
  it("画面を開いたままの主催者に、申し込みの通知と新しい未読の数が届く。ほかの人には届かない", async () => {
    const organizer = await signup("org@example.com");
    const user = await signup("user@example.com");
    const bystander = await signup("other@example.com");
    const id = await createEvent(organizer);

    const orgSocket = connect(organizer.cookie);
    const otherSocket = connect(bystander.cookie);
    await Promise.all([connected(orgSocket), connected(otherSocket)]);
    const otherReceived: unknown[] = [];
    otherSocket.on("notification:new", (payload) => otherReceived.push(payload));
    const received = new Promise<{ notification: Item; unreadCount: number }>((resolve) => {
      orgSocket.once("notification:new", resolve);
    });

    await register(user, id);
    const payload = await received;
    expect(payload.notification).toMatchObject({ type: "NEW_REGISTRATION", event: { id }, read: false });
    expect(payload.unreadCount).toBe(1);
    expect(otherReceived).toEqual([]);
  });

  // NA-17（機能定義書 06 4.1「トークンの期限」）
  it("つないだあとに期限が切れても届き続け、つなぎ直すときは断る", async () => {
    const short = await createTestApp({ env: { ACCESS_TOKEN_TTL_SECONDS: 2 } });
    try {
      await short.app.listen(0, "127.0.0.1");
      const url = `http://127.0.0.1:${String((short.app.getHttpServer().address() as AddressInfo).port)}`;
      const response = await request(short.server)
        .post("/api/auth/register")
        .set("Origin", TEST_ORIGIN)
        .send({ inviteCode: TEST_INVITE_CODE, email: "short@example.com", displayName: "太郎", password: "abc12345" });
      const cookie = cookieHeader(response);
      const socket = connect(cookie, url);
      await connected(socket);
      const received = new Promise((resolve) => socket.once("notification:new", resolve));

      await new Promise((resolve) => setTimeout(resolve, 2500));
      expect((await request(short.server).get("/api/auth/me").set("Cookie", cookie)).body.error.code).toBe("TOKEN_EXPIRED");
      short.app.get(NotificationsGateway).emitTo(BigInt(response.body.id as string), { unreadCount: 1 });
      await expect(received).resolves.toEqual({ unreadCount: 1 });
      await expect(connected(connect(cookie, url))).rejects.toThrow("TOKEN_EXPIRED");
      socket.disconnect();
    } finally {
      await short.app.close();
    }
  });

  // NA-16 権限：ログインしていなければつなげない
  it.each([
    ["Cookie なし", undefined, "AUTH_REQUIRED"],
    ["正しくないトークン", "access_token=abc", "TOKEN_EXPIRED"],
  ])("%s ではつなげない", async (_label, cookie, message) => {
    await expect(connected(connect(cookie))).rejects.toThrow(message);
  });
});
