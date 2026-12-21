// 探す画面の日付の欄(docs/テスト設計/05_画面の部品.md UI-28〜30、CR-008、受け入れ条件 AC-3-2、AC-3-7)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { Me } from "../api/types";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";

vi.mock("../api", async () => ({ api: (await import("./../api/real-api")).api }));

configure({ asyncUtilTimeout: 5000 });

const TARO: Me = { id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };

beforeEach(() => {
  // 今日を日本時間の 2027年1月10日 にする(日付だけ動かし、タイマーは本物のまま)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T03:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  vi.spyOn(api.auth, "me").mockResolvedValue(TARO);
  vi.spyOn(api, "categories").mockResolvedValue([]);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function open(path: string) {
  const list = vi.spyOn(api.events, "list").mockResolvedValue({ items: [], nextCursor: null });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { router, list, user: userEvent.setup() };
}

const fromField = () => screen.findByRole("textbox", { name: "この日から" });
const toField = () => screen.findByRole("textbox", { name: "この日まで" });

describe("S-3 探す画面の日付の欄(CR-008)", () => {
  // UI-28
  it("欄を押すと自前のカレンダーが開き、日を押すと閉じて絞り込む", async () => {
    const { router, list, user } = open("/");
    await user.click(await fromField());
    expect(screen.getByRole("dialog", { name: "この日からのカレンダー" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "翌月" })).toHaveTextContent("＋");
    await user.click(screen.getByRole("button", { name: "2027年1月15日" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await fromField()).toHaveValue("2027/01/15");
    expect(router.state.location.search).toBe("?from=2027-01-15");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ from: "2027-01-15" }, null));
  });

  // UI-29
  it("範囲が逆の日を選ぶとお知らせを出し、条件も欄も変えない", async () => {
    const { router, user } = open("/?from=2027-01-15");
    expect(await fromField()).toHaveValue("2027/01/15");
    await user.click(await toField());
    await user.click(screen.getByRole("button", { name: "2027年1月10日" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("日付の範囲が正しくありません");
    expect(router.state.location.search).toBe("?from=2027-01-15");
    expect(await toField()).toHaveValue("");
    expect(await toField()).toHaveAttribute("aria-invalid", "true");
  });

  // UI-30
  it("条件の札の×で、2つの欄も空になる", async () => {
    const { router, user } = open("/?from=2027-01-10&to=2027-01-12");
    expect(await fromField()).toHaveValue("2027/01/10");
    expect(await toField()).toHaveValue("2027/01/12");
    await user.click(screen.getByRole("button", { name: "条件「2027-01-10〜2027-01-12」を消す" }));

    expect(router.state.location.search).toBe("");
    expect(await fromField()).toHaveValue("");
    expect(await toField()).toHaveValue("");
  });
});
