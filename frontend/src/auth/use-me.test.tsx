// ログインしている人の確かめ(docs/テスト設計/04_画面のロジック.md AP-16、AP-19)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError } from "../api/types";
import { useMe } from "./use-me";

vi.mock("../api", () => ({ api: { auth: { me: vi.fn() } } }));
const me = vi.mocked(api.auth.me);

function renderUseMe() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useMe(), { wrapper });
}

beforeEach(() => {
  me.mockReset();
});

describe("useMe", () => {
  // AP-19
  it("ログインしていない(401 AUTH_REQUIRED)ときは null", async () => {
    me.mockRejectedValue(new ApiError(401, "AUTH_REQUIRED", "ログインしてください"));
    const { result } = renderUseMe();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  // AP-16
  it("ログインの確かめがまだない(NOT_IMPLEMENTED)ときも null にして、画面を止めない", async () => {
    me.mockRejectedValue(new ApiError(0, "NOT_IMPLEMENTED", "この機能はまだ作っていません"));
    const { result } = renderUseMe();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("サーバーが止まっている(503)ときは、エラーのまま返す", async () => {
    me.mockRejectedValue(new ApiError(503, "SERVICE_UNAVAILABLE", "準備ができていません", undefined, "abc-123"));
    const { result } = renderUseMe();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ errorId: "abc-123" });
  });
});
