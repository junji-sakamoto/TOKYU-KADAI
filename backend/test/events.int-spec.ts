// イベントの窓口（docs/テスト設計/03_窓口.md 段階2 EA、docs/機能定義書/02_イベント.md 7章、受け入れ条件 AC-2-1〜AC-2-10）。
// 段階2で書いたときは申し込みの窓口がなかったので、申し込みがある場面は、申し込みの行と参加者数を直接入れて作る
// （申し込みの窓口そのものは、段階4の registrations.int-spec.ts で確かめる）
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { cookieHeader } from "./support/cookies.js";
import { truncateAll } from "./support/database.js";
import { hoursFromNow, insertEvent, insertRegistration } from "./support/events.js";
import { createTestApp, TEST_INVITE_CODE, TEST_ORIGIN } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let prisma: PrismaService;

beforeAll(async () => {
  t = await createTestApp();
  prisma = new PrismaService();
});
afterAll(async () => {
  await t.app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});

type Account = { cookie: string; id: string };

/** 登録して、Cookie と自分の ID を返す */
async function signup(email: string, displayName = "太郎"): Promise<Account> {
  const response = await request(t.server)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ inviteCode: TEST_INVITE_CODE, email, displayName, password: "abc12345" });
  return { cookie: cookieHeader(response), id: response.body.id as string };
}

const get = (who: Account, path: string) => request(t.server).get(path).set("Cookie", who.cookie);
const send = (who: Account, method: "post" | "patch" | "delete", path: string, body?: object) =>
  request(t.server)[method](path).set("Origin", TEST_ORIGIN).set("Cookie", who.cookie).send(body);

/** 作るときの本文。開始は明日 */
function eventBody(overrides: Record<string, unknown> = {}) {
  const startsAt = hoursFromNow(24);
  return {
    title: "React 入門ハンズオン",
    description: "はじめて React を触る人向けの勉強会です。",
    categoryId: 1,
    tags: ["react", "初心者"],
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
    deadlineAt: null,
    format: "VENUE",
    venue: "渋谷〇〇ビル 5F",
    onlineUrl: null,
    capacity: 30,
    publish: true,
    ...overrides,
  };
}

async function createEvent(who: Account, overrides: Record<string, unknown> = {}): Promise<string> {
  const response = await send(who, "post", "/api/events", eventBody(overrides));
  expect(response.status).toBe(201);
  return response.body.id as string;
}

let organizer: Account;
let other: Account;
beforeEach(async () => {
  organizer = await signup("organizer@example.com", "主催者");
  other = await signup("other@example.com", "ほかの人");
});

describe("ログインと送り元", () => {
  // EA-01
  it.each([
    ["GET", "/api/categories"],
    ["GET", "/api/tags?prefix=r"],
    ["GET", "/api/events"],
    ["POST", "/api/events"],
    ["GET", "/api/events/1"],
    ["PATCH", "/api/events/1"],
    ["POST", "/api/events/1/publish"],
    ["POST", "/api/events/1/cancel"],
    ["DELETE", "/api/events/1"],
    ["GET", "/api/users/1/events"],
  ])("ログインしていなければ %s %s は 401", async (method, path) => {
    const response = await request(t.server)[method.toLowerCase() as "get"](path).set("Origin", TEST_ORIGIN);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  // EA-02
  it.each([
    ["post", "/api/events"],
    ["patch", "/api/events/1"],
    ["post", "/api/events/1/publish"],
    ["post", "/api/events/1/cancel"],
    ["delete", "/api/events/1"],
  ] as const)("送り元がなければ %s %s は 403", async (method, path) => {
    const response = await request(t.server)[method](path).set("Cookie", organizer.cookie).send(eventBody());
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });
});

describe("作る・公開する", () => {
  // EA-03（AC-2-1）
  it("下書きで作り、公開すると一覧に出る", async () => {
    const created = await send(organizer, "post", "/api/events", eventBody({ publish: false }));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: "DRAFT", isOrganizer: true, organizer: { displayName: "主催者" } });
    expect((await get(organizer, "/api/events")).body.items).toEqual([]);

    const published = await send(organizer, "post", `/api/events/${created.body.id}/publish`);
    expect(published.status).toBe(200);
    expect(published.body).toMatchObject({ status: "PUBLISHED", availability: "OPEN" });
    expect((await get(other, "/api/events")).body.items.map((e: { id: string }) => e.id)).toEqual([created.body.id]);
  });

  // EA-04（AC-2-3）
  it("日本時間の 2027年1月10日 10:00 は、データベースに UTC の 01:00 で入る", async () => {
    // 作るときは開始が今より後であることを確かめるので、その日より前に流したときだけ窓口で作る。
    // その日を過ぎたら、同じ時刻の扱いはリポジトリのテスト（EVR-06）で確かめ続ける
    const startsAt = "2027-01-10T01:00:00.000Z";
    if (Date.now() >= Date.parse(startsAt)) return;
    const id = await createEvent(organizer, { startsAt, endsAt: "2027-01-10T03:00:00.000Z" });
    const rows = await prisma.$queryRaw<{ text: string }[]>`SELECT starts_at::text AS text FROM events WHERE id = ${BigInt(id)}`;
    expect(rows[0].text).toBe("2027-01-10 01:00:00+00");
    expect((await get(other, `/api/events/${id}`)).body.startsAt).toBe(startsAt);
  });

  // EA-17
  it("入力が違えば、項目ごとの文言を返す", async () => {
    const response = await send(organizer, "post", "/api/events", eventBody({ title: "", capacity: 0 }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(response.body.error.fields).sort()).toEqual(["capacity", "title"]);
  });
});

describe("見せ分け", () => {
  // EA-05（AC-2-2）
  it("ほかの人の下書きは、詳細も一覧も見つからない", async () => {
    const id = await createEvent(organizer, { publish: false });
    const detail = await get(other, `/api/events/${id}`);
    expect(detail.status).toBe(404);
    expect(detail.body.error.code).toBe("NOT_FOUND");
    expect((await get(other, "/api/events")).body.items).toEqual([]);
    expect((await get(other, `/api/users/${organizer.id}/events`)).body.items).toEqual([]);
    expect((await get(organizer, `/api/events/${id}`)).status).toBe(200);
  });

  // EA-11（AC-2-9）
  it("オンラインの参加用の URL は、主催者と申し込み中の人にだけ返す", async () => {
    const url = "https://meet.example.com/abc";
    const id = await createEvent(organizer, { format: "ONLINE", venue: null, onlineUrl: url });
    const registered = await signup("registered@example.com", "参加者");
    await insertRegistration(prisma, BigInt(id), BigInt(registered.id));

    expect((await get(organizer, `/api/events/${id}`)).body.onlineUrl).toBe(url);
    expect((await get(registered, `/api/events/${id}`)).body).toMatchObject({ onlineUrl: url, isRegistered: true });
    expect((await get(other, `/api/events/${id}`)).body).toMatchObject({ onlineUrl: null, isRegistered: false });
    expect((await get(other, "/api/events")).body.items[0].onlineUrl).toBeNull();
    expect((await get(registered, "/api/events")).body.items[0].onlineUrl).toBe(url);
  });

  // EA-12（AC-2-10）
  it("タイトルと説明の HTML は、文字のまま返す", async () => {
    const script = "<script>alert(1)</script>";
    const id = await createEvent(organizer, { title: script, description: `${script}\n<b>太字</b>` });
    const response = await get(other, `/api/events/${id}`);
    expect(response.headers["content-type"]).toMatch(/^application\/json/);
    expect(response.body.title).toBe(script);
    expect(response.body.description).toBe(`${script}\n<b>太字</b>`);
  });
});

describe("主催者だけの操作", () => {
  // EA-06（AC-2-5）
  it("主催者でない人は、窓口を直接呼んでも断られ、データは変わらない", async () => {
    const id = await createEvent(organizer);
    expect((await get(other, `/api/events/${id}`)).body.isOrganizer).toBe(false);
    for (const [method, path, body] of [
      ["patch", `/api/events/${id}`, { title: "乗っ取り" }],
      ["post", `/api/events/${id}/publish`, undefined],
      ["post", `/api/events/${id}/cancel`, undefined],
      ["delete", `/api/events/${id}`, undefined],
    ] as const) {
      const response = await send(other, method, path, body);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(response.body.error.code).toBe("FORBIDDEN");
    }
    expect((await get(organizer, `/api/events/${id}`)).body).toMatchObject({ title: "React 入門ハンズオン", status: "PUBLISHED" });
  });

  // EA-18（あることを知らせない。機能定義書 01 7.1）
  it("ほかの人の下書きは、直す・公開・中止・削除のどれも 404 で、変わらない", async () => {
    const id = await createEvent(organizer, { publish: false });
    for (const [method, path, body] of [
      ["patch", `/api/events/${id}`, { title: "乗っ取り" }],
      ["post", `/api/events/${id}/publish`, undefined],
      ["post", `/api/events/${id}/cancel`, undefined],
      ["delete", `/api/events/${id}`, undefined],
    ] as const) {
      const response = await send(other, method, path, body);
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
    expect((await get(organizer, `/api/events/${id}`)).body).toMatchObject({ title: "React 入門ハンズオン", status: "DRAFT" });
  });

  // EA-19
  it("下書きと、始まったイベントは中止できない", async () => {
    const draft = await createEvent(organizer, { publish: false });
    const started = await insertEvent(prisma, BigInt(organizer.id), { startsAt: hoursFromNow(-1) });
    for (const id of [draft, String(started)]) {
      const response = await send(organizer, "post", `/api/events/${id}/cancel`);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("EVENT_NOT_OPEN");
    }
  });

  // EA-07（AC-2-6）
  it("定員を今の参加者数より少なくできない", async () => {
    const id = await createEvent(organizer);
    for (const name of ["a", "b", "c"]) {
      const user = await signup(`${name}@example.com`, name);
      await insertRegistration(prisma, BigInt(id), BigInt(user.id));
    }
    const tooSmall = await send(organizer, "patch", `/api/events/${id}`, { capacity: 2 });
    expect(tooSmall.status).toBe(409);
    expect(tooSmall.body.error).toMatchObject({
      code: "CAPACITY_TOO_SMALL",
      fields: { capacity: ["定員は、今の参加者数（3人）より少なくできません"] },
    });
    const same = await send(organizer, "patch", `/api/events/${id}`, { capacity: 3 });
    expect(same.status).toBe(200);
    expect(same.body).toMatchObject({ capacity: 3, remainingSeats: 0, availability: "FULL" });
  });

  // EA-08（AC-2-7）
  it("申し込みがあれば消せず、中止はできる", async () => {
    const id = await createEvent(organizer);
    await insertRegistration(prisma, BigInt(id), BigInt(other.id));
    const removed = await send(organizer, "delete", `/api/events/${id}`);
    expect(removed.status).toBe(409);
    expect(removed.body.error.code).toBe("HAS_REGISTRATIONS");

    const canceled = await send(organizer, "post", `/api/events/${id}/cancel`);
    expect(canceled.status).toBe(200);
    expect(canceled.body).toMatchObject({ status: "CANCELED", availability: "CANCELED", registeredCount: 1 });
    // 中止のあとは直せず、一覧にも出ない
    expect((await send(organizer, "patch", `/api/events/${id}`, { title: "x" })).status).toBe(409);
    expect((await get(other, "/api/events")).body.items).toEqual([]);
  });

  // EA-09
  it("申し込みがなければ消せる", async () => {
    const id = await createEvent(organizer);
    expect((await send(organizer, "delete", `/api/events/${id}`)).status).toBe(204);
    expect((await get(organizer, `/api/events/${id}`)).status).toBe(404);
  });

  it("直すと、送った項目だけが変わる", async () => {
    const id = await createEvent(organizer);
    const response = await send(organizer, "patch", `/api/events/${id}`, { title: "新しい題", tags: ["vite"] });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ title: "新しい題", tags: ["vite"], venue: "渋谷〇〇ビル 5F", capacity: 30 });
  });
});

describe("タグとカテゴリ", () => {
  // EA-10（AC-2-8）
  it("React と react は同じタグになり、6つは付けられない", async () => {
    const a = await createEvent(organizer, { tags: ["React"] });
    const b = await createEvent(organizer, { tags: ["ＲＥＡＣＴ"] });
    expect((await get(other, `/api/events/${a}`)).body.tags).toEqual(["react"]);
    expect((await get(other, `/api/events/${b}`)).body.tags).toEqual(["react"]);
    expect(await prisma.tag.count()).toBe(1);

    const six = await send(organizer, "post", "/api/events", eventBody({ tags: ["a", "b", "c", "d", "e", "f"] }));
    expect(six.status).toBe(400);
    expect(six.body.error.fields).toEqual({ tags: ["タグは5つまでです"] });
  });

  // EA-14
  it("カテゴリは8つを決めた順に返し、タグの候補は正規化して前の一致で探す", async () => {
    const categories = await get(other, "/api/categories");
    expect(categories.status).toBe(200);
    expect(categories.body).toHaveLength(8);
    expect(categories.body[0]).toEqual({ id: 1, slug: "programming", name: "プログラミング" });

    await createEvent(organizer, { tags: ["react", "redux", "vite"] });
    expect((await get(other, "/api/tags?prefix=Re")).body).toEqual(["react", "redux"]);
    expect((await get(other, `/api/tags?prefix=${encodeURIComponent("ＲＥ")}`)).body).toEqual(["react", "redux"]);
  });
});

describe("一覧とほかの人の主催の一覧", () => {
  // EA-13
  it("20件ずつ返し、続きの印で次を読む。読めない印は 400", async () => {
    const organizerId = BigInt(organizer.id);
    for (let i = 0; i < 21; i++) await insertEvent(prisma, organizerId, { startsAt: hoursFromNow(10 + i) });
    const first = await get(other, "/api/events");
    expect(first.body.items).toHaveLength(20);
    expect(typeof first.body.nextCursor).toBe("string");
    const second = await get(other, `/api/events?cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();

    const broken = await get(other, "/api/events?cursor=abc");
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe("BAD_REQUEST");
  });

  // EA-15
  it("その人が主催する、これからの公開中だけ。いない人は 404", async () => {
    const organizerId = BigInt(organizer.id);
    const upcoming = await insertEvent(prisma, organizerId);
    const past = hoursFromNow(-3);
    await insertEvent(prisma, organizerId, { startsAt: past, endsAt: hoursFromNow(-1), deadlineAt: past });
    await insertEvent(prisma, organizerId, { status: "DRAFT", publishedAt: null });
    await insertEvent(prisma, organizerId, { status: "CANCELED", canceledAt: new Date() });
    await insertEvent(prisma, BigInt(other.id));

    const response = await get(other, `/api/users/${organizer.id}/events`);
    expect(response.status).toBe(200);
    expect(response.body.items.map((e: { id: string }) => e.id)).toEqual([String(upcoming)]);
    expect((await get(other, "/api/users/999999/events")).status).toBe(404);
  });

  // EA-16
  it.each([
    ["/api/events/abc", 400],
    ["/api/events/1.5", 400],
    ["/api/events/999999", 404],
    ["/api/users/abc/events", 400],
  ])("%s は %i", async (path, status) => {
    expect((await get(other, path)).status).toBe(status);
  });
});

describe("探す（段階3。docs/テスト設計/03_窓口.md SA、docs/機能定義書/03_探す.md 7章）", () => {
  const titles = async (path: string) => {
    const response = await get(other, path);
    expect(response.status).toBe(200);
    return (response.body.items as { title: string }[]).map((e) => e.title);
  };

  // SA-01
  it("キーワードと絞り込みを組み合わせられる", async () => {
    const online = { format: "ONLINE", venue: null, onlineUrl: "https://meet.example.com/a" };
    await createEvent(organizer, { title: "React 入門 オンライン", tags: ["React", "初心者"], ...online });
    await createEvent(organizer, { title: "React 入門 会場", tags: ["react"] });
    await createEvent(organizer, { title: "React 応用 オンライン", tags: ["react"], ...online });
    await createEvent(organizer, { title: "React 入門 デザイン", categoryId: 5, tags: ["react"], ...online });
    const full = await createEvent(organizer, { title: "React 入門 満席", capacity: 1, tags: ["react"], ...online });
    await prisma.event.update({ where: { id: BigInt(full) }, data: { registeredCount: 1 } });

    // AC-3-1：全角の空白で区切った両方の言葉を含むもの
    expect(await titles(`/api/events?q=${encodeURIComponent("react　入門")}`)).toEqual([
      "React 入門 オンライン",
      "React 入門 会場",
      "React 入門 デザイン",
      "React 入門 満席",
    ]);
    // AC-3-2：組み合わせ
    const all = `q=${encodeURIComponent("React 入門")}&category=programming&tag=REACT&format=ONLINE&available=1`;
    expect(await titles(`/api/events?${all}`)).toEqual(["React 入門 オンライン"]);
    expect(await titles(`/api/events?tag=react&tag=${encodeURIComponent("初心者")}`)).toEqual(["React 入門 オンライン"]);
  });

  // SA-02
  it("日付「1月10日〜1月10日」は、1月10日 0:00（日本時間）に始まるものは出て、1月9日 23:59 のものは出ない（AC-3-4）", async () => {
    const at = (iso: string, title: string) => {
      const startsAt = new Date(iso);
      return insertEvent(prisma, BigInt(organizer.id), {
        title,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3_600_000),
        deadlineAt: startsAt,
      });
    };
    await at("2099-01-09T14:59:00.000Z", "1月9日 23:59");
    await at("2099-01-09T15:00:00.000Z", "1月10日 0:00");
    await at("2099-01-10T15:00:00.000Z", "1月11日 0:00");
    expect(await titles("/api/events?from=2099-01-10&to=2099-01-10")).toEqual(["1月10日 0:00"]);
  });

  // SA-03
  it("並べ替えと過去のイベント", async () => {
    const id = BigInt(organizer.id);
    const a = await insertEvent(prisma, id, { title: "A", startsAt: hoursFromNow(10), registeredCount: 1 });
    await insertEvent(prisma, id, { title: "B", startsAt: hoursFromNow(20), registeredCount: 5 });
    await insertEvent(prisma, id, { title: "C", startsAt: hoursFromNow(30), registeredCount: 3 });
    // 新しく作られた順は、作った日時で決まる（A を一番古くする）
    await prisma.event.update({ where: { id: a }, data: { createdAt: new Date("2026-01-01T00:00:00.000Z") } });
    const ended = (h: number, title: string) => {
      const startsAt = hoursFromNow(h);
      return insertEvent(prisma, id, { title, startsAt, endsAt: hoursFromNow(h + 1), deadlineAt: startsAt });
    };
    await ended(-48, "古い過去");
    await ended(-5, "新しい過去");

    expect(await titles("/api/events")).toEqual(["A", "B", "C"]);
    expect(await titles("/api/events?sort=new")).toEqual(["C", "B", "A"]);
    expect(await titles("/api/events?sort=popular")).toEqual(["B", "C", "A"]);
    expect(await titles("/api/events?past=1&sort=popular")).toEqual(["新しい過去", "古い過去"]);
  });

  // SA-04
  it("条件を付けたまま続きを読める。同じものが2回出ない（AC-3-6）", async () => {
    const id = BigInt(organizer.id);
    for (let i = 0; i < 21; i++) await insertEvent(prisma, id, { title: `Vite ${i}`, startsAt: hoursFromNow(10 + i) });
    await insertEvent(prisma, id, { title: "ほかの勉強会", startsAt: hoursFromNow(5) });
    const first = await get(other, "/api/events?q=vite&sort=new");
    expect(first.body.items).toHaveLength(20);
    const second = await get(other, `/api/events?q=vite&sort=new&cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
    const ids = [...first.body.items, ...second.body.items].map((e: { id: string }) => e.id);
    expect(new Set(ids).size).toBe(21);
  });

  // SA-05
  it.each([
    ["日付でない from", "from=abc"],
    ["知らない開催形式", "format=HYBRID"],
    ["タグが6つ", "tag=a&tag=b&tag=c&tag=d&tag=e&tag=f"],
    ["知らない並べ替え", "sort=old"],
  ])("%s は 400", async (_label, query) => {
    const response = await get(other, `/api/events?${query}`);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("並べ替えを変えたのに前の続きの印を付けると 400", async () => {
    for (let i = 0; i < 21; i++) await insertEvent(prisma, BigInt(organizer.id), { startsAt: hoursFromNow(10 + i) });
    const first = await get(other, "/api/events?sort=new");
    const response = await get(other, `/api/events?cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(response.status).toBe(400);
  });

  // SA-06
  it("知らないカテゴリは、エラーにせず0件", async () => {
    await createEvent(organizer);
    const response = await get(other, "/api/events?category=nothing");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], nextCursor: null });
  });
});
