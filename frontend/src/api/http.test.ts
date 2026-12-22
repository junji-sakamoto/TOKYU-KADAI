// サーバーを呼ぶ共通の部分(docs/テスト設計/04_画面のロジック.md AP-01〜09)。
// 本物のサーバーは呼ばず、fetch をまねにする
import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, requestBlob, setSessionExpiredHandler } from "./http";
import { ApiError, errorMessage } from "./types";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

/** JSON の返事を作る */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** request が投げた ApiError を取り出す */
async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw new Error("ApiError ではないものが投げられた", { cause: error });
  }
  throw new Error("エラーにならなかった");
}

describe("request の成功", () => {
  // AP-01
  it("成功した返事の JSON を返す", async () => {
    fetchMock.mockResolvedValue(json(200, { status: "ok" }));
    await expect(request("GET", "/health")).resolves.toEqual({ status: "ok" });
  });

  // AP-02
  it("中身のない成功(204)は、何も返さない", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(request("DELETE", "/events/1")).resolves.toBeUndefined();
  });
});

describe("request のエラー", () => {
  // AP-03
  it("エラーの JSON から ApiError を作る", async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: "EVENT_FULL", message: "満席です" } }));
    const error = await errorOf(request("POST", "/events/1/registrations"));
    expect(error).toMatchObject({ status: 409, code: "EVENT_FULL", message: "満席です" });
  });

  // AP-04
  it("項目ごとのエラー(fields)も受け取る", async () => {
    const fields = { title: ["入力してください"] };
    fetchMock.mockResolvedValue(json(400, { error: { code: "VALIDATION_FAILED", message: "入力を確かめてください", fields } }));
    const error = await errorOf(request("POST", "/events", {}));
    expect(error).toMatchObject({ status: 400, code: "VALIDATION_FAILED", fields });
  });

  // AP-05
  it("500・503 の errorId を受け取り、画面に出す文言に付ける", async () => {
    fetchMock.mockResolvedValue(
      json(503, { error: { code: "SERVICE_UNAVAILABLE", message: "準備ができていません", errorId: "abc-123" } }),
    );
    const error = await errorOf(request("GET", "/health"));
    expect(error).toMatchObject({ status: 503, code: "SERVICE_UNAVAILABLE", errorId: "abc-123" });
    expect(errorMessage(error)).toBe("準備ができていません（エラー番号：abc-123）");
  });

  it("errorId がないときは、文言に何も付けない", () => {
    expect(errorMessage(new ApiError(409, "EVENT_FULL", "満席です"))).toBe("満席になったため申し込めませんでした");
  });

  // AP-06
  it.each([
    ["502 で HTML", () => new Response("<html>Bad Gateway</html>", { status: 502 })],
    ["500 で中身なし", () => new Response(null, { status: 500 })],
    ["形の違う JSON", () => json(500, { message: "oops" })],
  ])("エラーの形でない返事(%s)でも、INTERNAL_ERROR にして止まらない", async (_, response) => {
    fetchMock.mockResolvedValue(response());
    const error = await errorOf(request("GET", "/health"));
    expect(error.code).toBe("INTERNAL_ERROR");
  });

  // AP-07
  it("サーバーにつながらないときは NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await errorOf(request("GET", "/health"));
    expect(error.code).toBe("NETWORK_ERROR");
    expect(errorMessage(error)).toBe("サーバーにつながりませんでした。時間をおいてもう一度お試しください");
  });
});

describe("トークンの出し直し", () => {
  const expired = () => json(401, { error: { code: "TOKEN_EXPIRED", message: "期限切れ" } });
  const sessionExpired = vi.fn();

  beforeEach(() => {
    sessionExpired.mockReset();
    setSessionExpiredHandler(sessionExpired);
  });

  /** 呼ばれた URL とメソッドの並び */
  const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);

  // RF-01
  it("期限が切れたら出し直して、同じ頼みを同じ本文でもう一度送る", async () => {
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    await expect(request("PATCH", "/me/profile", { displayName: "花子" })).resolves.toEqual({ ok: true });
    expect(calls()).toEqual(["PATCH /api/me/profile", "POST /api/auth/refresh", "PATCH /api/me/profile"]);
    expect(fetchMock.mock.calls[2][1]?.body).toBe('{"displayName":"花子"}');
  });

  // RF-02
  it("同時にいくつも切れても、出し直しは1回だけ。3つとも送り直して成功する", async () => {
    // 1回目の3つは期限切れ。出し直しは、こちらで終わらせるまで待たせる
    let finishRefresh: (response: Response) => void = () => {};
    fetchMock.mockImplementation((url) =>
      url === "/api/auth/refresh"
        ? new Promise((resolve) => (finishRefresh = resolve))
        : Promise.resolve(expired()),
    );
    const results = Promise.all([request("GET", "/a"), request("GET", "/b"), request("GET", "/c")]);
    await vi.waitFor(() => expect(calls()).toContain("POST /api/auth/refresh"));
    await vi.waitFor(() => expect(calls().filter((c) => c.startsWith("GET"))).toHaveLength(3));

    // 出し直しを終わらせる。送り直しは成功にする
    fetchMock.mockImplementation((url) => Promise.resolve(json(200, { url })));
    finishRefresh(new Response(null, { status: 204 }));
    await expect(results).resolves.toEqual([{ url: "/api/a" }, { url: "/api/b" }, { url: "/api/c" }]);
    expect(calls().filter((c) => c === "POST /api/auth/refresh")).toHaveLength(1);
  });

  // RF-03
  it("出し直しに失敗したら、ログインの期限切れとして知らせ、ログインの状態を消す", async () => {
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json(401, { error: { code: "AUTH_REQUIRED", message: "x" } }));
    const error = await errorOf(request("GET", "/auth/me"));
    expect(error).toMatchObject({ status: 401, code: "TOKEN_EXPIRED" });
    expect(errorMessage(error)).toBe("ログインの期限が切れました。もう一度ログインしてください");
    expect(sessionExpired).toHaveBeenCalledOnce();
  });

  // RF-04
  it("送り直しても切れていたら、もう出し直さない", async () => {
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(expired());
    const error = await errorOf(request("GET", "/users/1"));
    expect(error.code).toBe("TOKEN_EXPIRED");
    expect(calls()).toEqual(["GET /api/users/1", "POST /api/auth/refresh", "GET /api/users/1"]);
  });

  // RF-05
  it.each([
    [401, "AUTH_REQUIRED"],
    [401, "LOGIN_FAILED"],
    [403, "FORBIDDEN"],
    [500, "INTERNAL_ERROR"],
  ])("TOKEN_EXPIRED のときだけ出し直す（%i %s は出し直さない）", async (status, code) => {
    fetchMock.mockResolvedValueOnce(json(status, { error: { code, message: "x" } }));
    expect((await errorOf(request("GET", "/users/1"))).code).toBe(code);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  // RF-06
  it.each(["/auth/refresh", "/auth/login", "/auth/register", "/auth/logout"])(
    "ログインの窓口そのもの（%s）では出し直さない",
    async (path) => {
      fetchMock.mockResolvedValueOnce(expired());
      expect((await errorOf(request("POST", path))).code).toBe("TOKEN_EXPIRED");
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  // RF-07
  it("出し直しの途中でつながらなくなっても、待っていた頼みはみな NETWORK_ERROR で終わる", async () => {
    fetchMock.mockImplementation((url) =>
      url === "/api/auth/refresh" ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve(expired()),
    );
    const errors = await Promise.all([errorOf(request("GET", "/a")), errorOf(request("GET", "/b"))]);
    expect(errors.map((e) => e.code)).toEqual(["NETWORK_ERROR", "NETWORK_ERROR"]);
    expect(sessionExpired).not.toHaveBeenCalled();
  });
});

describe("request の送り方", () => {
  // AP-08
  it("同じサーバーの /api/… を、Cookie を送る設定で呼ぶ", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await request("GET", "/health");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/health");
    expect(init).toMatchObject({ method: "GET", credentials: "same-origin" });
    expect(init?.body).toBeUndefined();
  });

  // AP-09
  it("本文がある頼みは JSON で送る", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await request("POST", "/events", { a: 1 });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(init?.body).toBe('{"a":1}');
  });
});

describe("requestBlob(段階5。CSV)", () => {
  // AP-28
  it("期限切れなら1回だけ出し直して送り直し、ファイルを受け取る", async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: "TOKEN_EXPIRED", message: "期限切れ" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("\uFEFF表示名\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8" } }));
    const blob = await requestBlob("/events/1/participants.csv");
    expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`)).toEqual([
      "GET /api/events/1/participants.csv",
      "POST /api/auth/refresh",
      "GET /api/events/1/participants.csv",
    ]);
    expect([...new Uint8Array(await blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  // AP-28
  it("断られたときは、エラーの JSON から ApiError を作る", async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: "FORBIDDEN", message: "この操作は主催者だけができます" } }));
    const error = await errorOf(requestBlob("/events/1/participants.csv"));
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN", message: "この操作は主催者だけができます" });
  });
});
