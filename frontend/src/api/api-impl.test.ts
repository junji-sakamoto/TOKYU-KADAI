// ダミーと本物の、2つの形の呼び出し(docs/テスト設計/04_画面のロジック.md AP-10、12、13)。
// どちらを使うかは vite.config.ts が決めるので、ここでは2つのファイルを直接読んで確かめる
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api as mockApi } from "./mock-api";
import { api as realApi } from "./real-api";
import { ApiError, errorMessage } from "./types";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("ダミーの形(mock)", () => {
  // AP-10
  it("ダミーのデータを返し、fetch を呼ばない", async () => {
    // ダミーの一覧はログインが要るので、デモの操作盤と同じ方法でログインする
    mockApi.demo?.switchUser("1");
    const page = await mockApi.events.list({});
    expect(page.items.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("デモの操作盤と見本がある", () => {
    expect(mockApi.demo?.hints.accounts.length).toBeGreaterThan(0);
  });
});

describe("本物の形(real)", () => {
  // AP-12
  it("本物にした呼び出し(health)は GET /api/health を呼ぶ", async () => {
    fetchMock.mockResolvedValue(Response.json({ status: "ok" }));
    await expect(realApi.health()).resolves.toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/health");
  });

  // AP-13
  it("まだ作っていない機能は NOT_IMPLEMENTED で返し、fetch を呼ばない", async () => {
    // 段階6で通知を本物にしたので、段階7のカレンダーで確かめる
    const error = await realApi.calendar("2027-01-01", "2027-02-01", "all").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("NOT_IMPLEMENTED");
    expect(errorMessage(error)).toBe("この機能はまだ作っていません");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("デモの操作盤と見本はない", () => {
    expect(realApi.demo).toBeNull();
  });

  it("リアルタイムの通知を受け取る口は、何もせずに止められる", () => {
    const unsubscribe = realApi.notifications.subscribe(() => {});
    expect(() => unsubscribe()).not.toThrow();
  });
});
