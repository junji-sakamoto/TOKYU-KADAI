// サーバーを呼ぶ共通の部分(docs/テスト設計/04_画面のロジック.md AP-01〜09)。
// 本物のサーバーは呼ばず、fetch をまねにする
import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./http";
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
