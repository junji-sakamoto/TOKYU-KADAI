// 見出しのベルの未読の数(画面設計 4章「未読の数」。docs/テスト設計/05_画面の部品.md UI-51)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ME_KEY } from "../auth/use-me";
import { Layout } from "./Layout";
import { ToastProvider } from "./Toast";

vi.mock("../api", async () => ({ api: (await import("../api/real-api")).api }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ベルの未読の数", () => {
  // UI-51
  it.each([
    [0, "通知", null],
    [1, "通知（未読 1 件）", "1"],
    [99, "通知（未読 99 件）", "99"],
    [100, "通知（未読 99+ 件）", "99+"],
  ])("未読 %i 件", async (count, name, shown) => {
    const me = { id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };
    vi.spyOn(api.auth, "me").mockResolvedValue(me);
    vi.spyOn(api.notifications, "subscribe").mockReturnValue(() => {});
    const unread = vi.spyOn(api.notifications, "unreadCount").mockResolvedValue(count);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(ME_KEY, me);
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <RouterProvider router={createMemoryRouter([{ path: "/", element: <Layout /> }])} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(unread).toHaveBeenCalled());
    // 名前の中の空白の扱いは、jsdom と本物のブラウザで違うので、空白を除いて比べる
    const bell = await within(screen.getByRole("banner")).findByRole("link", { name: (n) => n.replace(/\s/g, "") === name.replace(/\s/g, "") });
    if (shown) expect(within(bell).getByText(shown)).toBeInTheDocument();
    else expect(bell).not.toHaveTextContent(/\d/);
  });
});
