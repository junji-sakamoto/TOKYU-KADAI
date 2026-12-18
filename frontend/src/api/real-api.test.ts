// 段階1で本物にした呼び出し(docs/テスト設計/04_画面のロジック.md AP-17、18、20)。
// fetch をまねにして、どの窓口をどう呼ぶかを確かめる
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./real-api";
import { ApiError } from "./types";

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

describe("段階2より後の呼び出し", () => {
  // AP-20
  it("その人が主催するイベントの一覧は、まだ作っていない扱いのまま。fetch を呼ばない", async () => {
    const error = await api.users.events("1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("NOT_IMPLEMENTED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
