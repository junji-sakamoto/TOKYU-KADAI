// サーバーの窓口の呼び出し(docs/テスト設計/04_画面のロジック.md AP-12、17、18、21〜36)。
// fetch をまねにして、どの窓口をどう呼ぶかを確かめる
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./real-api";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(Response.json({})));
  vi.stubGlobal("fetch", fetchMock);
});

/** 1回目の呼び出しのメソッド、URL、本文 */
function firstCall() {
  const [url, init] = fetchMock.mock.calls[0];
  return { method: init?.method, url, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) };
}

// AP-12
it("health は GET /api/health を呼ぶ", async () => {
  fetchMock.mockResolvedValue(Response.json({ status: "ok" }));
  await expect(api.health()).resolves.toEqual({ status: "ok" });
  expect(firstCall()).toMatchObject({ method: "GET", url: "/api/health" });
});

describe("ログインの呼び出し", () => {
  // AP-17
  it("login は POST /api/auth/login に、メールアドレスとパスワードを送る", async () => {
    await api.auth.login("taro@example.com", "abc12345");
    expect(firstCall()).toEqual({
      method: "POST",
      url: "/api/auth/login",
      body: { email: "taro@example.com", password: "abc12345" },
    });
  });

  it("signup は POST /api/auth/register に送る。パスワード(確認)は送らない", async () => {
    await api.auth.signup({
      inviteCode: "code",
      email: "taro@example.com",
      displayName: "太郎",
      password: "abc12345",
      passwordConfirm: "abc12345",
    } as Parameters<typeof api.auth.signup>[0]);
    expect(firstCall()).toEqual({
      method: "POST",
      url: "/api/auth/register",
      body: { inviteCode: "code", email: "taro@example.com", displayName: "太郎", password: "abc12345" },
    });
  });

  it("logout は POST /api/auth/logout、me は GET /api/auth/me", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.auth.logout();
    await api.auth.me();
    expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`)).toEqual([
      "POST /api/auth/logout",
      "GET /api/auth/me",
    ]);
  });
});

describe("プロフィールの呼び出し", () => {
  // AP-18
  it("updateProfile は PATCH /api/me/profile に、表示名と自己紹介を送る", async () => {
    await api.users.updateProfile({ displayName: "花子", bio: "よろしく" });
    expect(firstCall()).toEqual({ method: "PATCH", url: "/api/me/profile", body: { displayName: "花子", bio: "よろしく" } });
  });

  it("get は GET /api/users/{id}", async () => {
    await api.users.get("12");
    expect(firstCall()).toMatchObject({ method: "GET", url: "/api/users/12" });
  });
});

/** サーバーが返すイベント */
const serverEvent = { id: "12", title: "React 入門", onlineUrl: null, isOrganizer: false, status: "PUBLISHED", availability: "OPEN" };

describe("イベントの呼び出し", () => {
  // AP-21
  it("決めた窓口を、決めたメソッドで呼ぶ", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(serverEvent)));
    await api.events.get("12");
    await api.events.update("12", { title: "新しい題" } as Parameters<typeof api.events.update>[1]);
    await api.events.publish("12");
    await api.events.cancel("12");
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 204 })));
    await api.events.remove("12");
    fetchMock.mockImplementation(() => Promise.resolve(Response.json([])));
    await api.categories();
    await api.tags("ＲＥ #");
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [], nextCursor: null })));
    await api.users.events("2", "abc=");
    await api.users.events("2");
    expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`)).toEqual([
      "GET /api/events/12",
      "PATCH /api/events/12",
      "POST /api/events/12/publish",
      "POST /api/events/12/cancel",
      "DELETE /api/events/12",
      "GET /api/categories",
      `GET /api/tags?prefix=${encodeURIComponent("ＲＥ #")}`,
      "GET /api/users/2/events?cursor=abc%3D",
      "GET /api/users/2/events",
    ]);
  });

  it("作るときは、項目と publish を送る", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(serverEvent, { status: 201 })));
    const input = { title: "React 入門", capacity: 30 } as Parameters<typeof api.events.create>[0];
    await api.events.create(input, true);
    expect(firstCall()).toEqual({ method: "POST", url: "/api/events", body: { title: "React 入門", capacity: 30, publish: true } });
  });

  // AP-22(段階3で書き換え)
  it("一覧は、条件がなければ GET /api/events を呼び、続きの印を付ける", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [], nextCursor: null })));
    await api.events.list({});
    await api.events.list({ sort: "start" }, "next/1");
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["/api/events", "/api/events?cursor=next%2F1"]);
  });

  // AP-24
  it("一覧の条件を、URL の形にして送る。初めの値(開始の早い順)は付けない", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [], nextCursor: null })));
    await api.events.list(
      {
        q: "React 入門",
        category: "web",
        tag: ["react", "初心者"],
        from: "2027-01-10",
        to: "2027-01-31",
        format: "ONLINE",
        available: true,
        sort: "popular",
        past: true,
      },
      "abc",
    );
    await api.events.list({ q: "a&b=c", sort: "start" });
    const urls = fetchMock.mock.calls.map(([url]) => new URL(String(url), "http://localhost"));
    expect(urls[0].pathname).toBe("/api/events");
    expect([...urls[0].searchParams]).toEqual([
      ["q", "React 入門"],
      ["category", "web"],
      ["tag", "react"],
      ["tag", "初心者"],
      ["from", "2027-01-10"],
      ["to", "2027-01-31"],
      ["format", "ONLINE"],
      ["available", "1"],
      ["sort", "popular"],
      ["past", "1"],
      ["cursor", "abc"],
    ]);
    // 記号は URL の形に直すので、ほかの条件と混ざらない
    expect([...urls[1].searchParams]).toEqual([["q", "a&b=c"]]);
  });

  // AP-23(段階8で書き換え)
  it("サーバーの返事を、変えずにそのまま返す", async () => {
    const full = { ...serverEvent, questionCount: 3, canAnnounce: true, feedback: "SENT" };
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(full)));
    expect(await api.events.get("12")).toEqual(full);
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [full], nextCursor: "n" })));
    expect(await api.events.list({})).toEqual({ items: [full], nextCursor: "n" });
  });
});

describe("申し込みの呼び出し(段階4)", () => {
  // AP-25
  it("申し込みとキャンセルは、そのイベントの registration を POST、DELETE する", async () => {
    await api.registrations.register("12");
    expect(firstCall()).toEqual({ method: "POST", url: "/api/events/12/registration", body: undefined });
    fetchMock.mockClear();
    await api.registrations.cancel("12");
    expect(firstCall()).toEqual({ method: "DELETE", url: "/api/events/12/registration", body: undefined });
  });

  // AP-25
  it("参加予定は、時期と続きの印を付けて GET する", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [serverEvent], nextCursor: "n" })));
    const page = await api.registrations.mine("upcoming");
    expect(firstCall()).toMatchObject({ method: "GET", url: "/api/me/registrations?tab=upcoming" });
    expect(page.nextCursor).toBe("n");
    expect(page.items[0]).toMatchObject({ id: serverEvent.id });
    fetchMock.mockClear();
    await api.registrations.mine("past", "a+b/c");
    expect(firstCall().url).toBe("/api/me/registrations?tab=past&cursor=a%2Bb%2Fc");
  });
});

describe("主催者の呼び出し(段階5)", () => {
  // AP-26
  it("主催するイベントは、タブと続きの印を付けて GET し、件数をそのまま返す", async () => {
    const counts = { draft: 1, published: 2, canceled: 0, ended: 3 };
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ items: [{ ...serverEvent, isOrganizer: true }], nextCursor: null, counts })),
    );
    const page = await api.organizer.events("draft");
    expect(firstCall()).toMatchObject({ method: "GET", url: "/api/me/events?tab=draft" });
    expect(page.counts).toEqual(counts);
    fetchMock.mockClear();
    await api.organizer.events("ended", "a+b/c");
    expect(firstCall().url).toBe("/api/me/events?tab=ended&cursor=a%2Bb%2Fc");
  });

  // AP-26
  it("参加者と数字は、そのイベントの participants と stats を GET する", async () => {
    await api.organizer.participants("12");
    await api.organizer.stats("12");
    expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`)).toEqual([
      "GET /api/events/12/participants",
      "GET /api/events/12/stats",
    ]);
  });

  // AP-27
  it("CSV は、中身を変えずにファイル(Blob)のまま受け取る。先頭の BOM が残る", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("表示名\r\n")]);
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(bytes, { headers: { "Content-Type": "text/csv; charset=utf-8" } })),
    );
    const blob = await api.organizer.csv("12");
    expect(firstCall()).toMatchObject({ method: "GET", url: "/api/events/12/participants.csv" });
    expect(blob).toBeInstanceOf(Blob);
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...bytes]);
  });
});

describe("通知の呼び出し(段階6)", () => {
  // AP-29
  it("一覧は GET /api/notifications。続きの印を付ける", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ items: [], nextCursor: null })));
    await api.notifications.list("abc");
    expect(firstCall()).toEqual({ method: "GET", url: "/api/notifications?cursor=abc", body: undefined });
  });

  it("未読の数は、数だけを返す", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ unreadCount: 3 })));
    await expect(api.notifications.unreadCount()).resolves.toBe(3);
    expect(firstCall()).toMatchObject({ method: "GET", url: "/api/notifications/unread-count" });
  });

  it("既読は POST /api/notifications/read。100件ずつに分けて送り、最後の未読の数を返す", async () => {
    let left = 2;
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({ unreadCount: --left })));
    const ids = Array.from({ length: 150 }, (_, i) => String(i + 1));
    await expect(api.notifications.markRead(ids)).resolves.toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(firstCall()).toEqual({ method: "POST", url: "/api/notifications/read", body: { ids: ids.slice(0, 100) } });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ ids: ids.slice(100) });
  });
});

describe("カレンダーの呼び出し(段階7)", () => {
  // AP-31
  it("GET /api/calendar に、期間と表示するイベントを付ける", async () => {
    const result = { items: [], truncated: true };
    fetchMock.mockResolvedValue(Response.json(result));
    await expect(api.calendar("2026-12-27T15:00:00.000Z", "2027-02-07T15:00:00.000Z", "mine")).resolves.toEqual(result);
    expect(firstCall()).toEqual({
      method: "GET",
      url: "/api/calendar?from=2026-12-27T15%3A00%3A00.000Z&to=2027-02-07T15%3A00%3A00.000Z&scope=mine",
      body: undefined,
    });
  });
});

describe("やり取りの呼び出し(段階8)", () => {
  // AP-32〜AP-35
  it.each<[string, () => Promise<unknown>, string, unknown?]>([
    ["質問の一覧", () => api.questions.list("12", "a+b"), "GET /api/events/12/questions?cursor=a%2Bb"],
    ["質問する", () => api.questions.ask("12", "質問"), "POST /api/events/12/questions", { body: "質問" }],
    ["答える", () => api.questions.answer("3", "答え"), "PUT /api/questions/3/answer", { answer: "答え" }],
    ["質問を消す", () => api.questions.remove("3"), "DELETE /api/questions/3"],
    ["お知らせを送る", () => api.announcements.send("12", { title: "題", body: "本文" }), "POST /api/events/12/announcements", { title: "題", body: "本文" }],
    ["自分の問い合わせ", () => api.inquiries.mine("n"), "GET /api/me/inquiries?cursor=n"],
    ["問い合わせる", () => api.inquiries.create({ category: "BUG", subject: "題", body: "本文" }), "POST /api/inquiries", { category: "BUG", subject: "題", body: "本文" }],
    ["問い合わせの詳細", () => api.inquiries.get("5"), "GET /api/inquiries/5"],
    ["返信する", () => api.inquiries.reply("5", "返信"), "POST /api/inquiries/5/replies", { body: "返信" }],
    ["運営者の一覧", () => api.operator.inquiries("CLOSED", "n"), "GET /api/operator/inquiries?status=CLOSED&cursor=n"],
    ["状態を変える", () => api.operator.setStatus("5", "CLOSED"), "PATCH /api/operator/inquiries/5", { status: "CLOSED" }],
    ["アンケートの結果", () => api.feedback.summary("12", "n"), "GET /api/me/events/12/feedback?cursor=n"],
  ])("%s", async (_label, call, expected, body) => {
    await call();
    const sent = firstCall();
    expect(`${sent.method} ${String(sent.url)}`).toBe(expected);
    expect(sent.body).toEqual(body);
  });

  // AP-36
  it("お知らせの一覧は、中身の配列だけを返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ items: [{ id: "1" }] }));
    await expect(api.announcements.list("12")).resolves.toEqual([{ id: "1" }]);
  });

  it("アンケートは、本文のない 201 でも成功にする", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    await expect(api.feedback.send("12", { rating: 4, comment: "" })).resolves.toBeUndefined();
    expect(firstCall()).toEqual({ method: "POST", url: "/api/events/12/feedback", body: { rating: 4, comment: "" } });
  });
});
