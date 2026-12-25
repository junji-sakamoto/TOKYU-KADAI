// ログインが切れたときの動き(docs/テスト設計/05_画面の部品.md UI-70、機能定義書 01 4.2)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setSessionExpiredHandler } from "../api/http";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";
import { expireSession } from "./expire-session";

const json = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: "ログインしてください" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => {
  setSessionExpiredHandler(() => {});
  vi.unstubAllGlobals();
});

describe("ログインが切れたとき", () => {
  it("画面を開いた直後に、出し直しも断られたら、「読み込み中…」で止まらず、ログインの画面に移る", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => Promise.resolve(url.endsWith("/auth/refresh") ? json(401, "AUTH_REQUIRED") : json(401, "TOKEN_EXPIRED"))),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["events", "前の人の一覧"], ["残ってはいけない中身"]);
    setSessionExpiredHandler(() => expireSession(client));
    const router = createMemoryRouter(routes, { initialEntries: ["/me/registrations"] });
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "ログイン" }, { timeout: 3000 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    // ログインしたら、開こうとしていた画面に戻れる(AC-1-5)
    expect(router.state.location.state).toEqual({ from: "/me/registrations" });
    expect(client.getQueryData(["events", "前の人の一覧"])).toBeUndefined();
  });
});
