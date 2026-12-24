// 「← 戻る」と、書く画面の「キャンセル」(画面設計 4章。docs/テスト設計/05_画面の部品.md UI-47、UI-52)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { EventItem } from "../api/types";
import { routes } from "../router";
import { BackLink } from "./BackLink";
import { ToastProvider } from "./Toast";

vi.mock("../api", async () => ({ api: (await import("../api/real-api")).api }));

configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  vi.restoreAllMocks();
});

/** 自分が主催する、公開中のイベント */
const EVENT: EventItem = {
  id: "12",
  title: "React 入門ハンズオン",
  description: "はじめて React を触る人向けの勉強会です。",
  category: { id: 1, slug: "programming", name: "プログラミング" },
  tags: [],
  organizer: { id: "1", displayName: "太郎" },
  status: "PUBLISHED",
  availability: "OPEN",
  startsAt: "2099-01-10T01:00:00.000Z",
  endsAt: "2099-01-10T03:00:00.000Z",
  deadlineAt: "2099-01-10T01:00:00.000Z",
  format: "VENUE",
  venue: "渋谷〇〇ビル 5F",
  onlineUrl: null,
  capacity: 30,
  registeredCount: 0,
  remainingSeats: 30,
  isOrganizer: true,
  isRegistered: false,
  createdAt: "2098-12-20T05:00:00.000Z",
  questionCount: 0,
  canAnnounce: false,
  feedback: null,
};

/** その URL を直接開いたところ(ブラウザの履歴に、ひとつ前の画面がない) */
function openDirectly(path: string) {
  window.history.replaceState(null, "", path);
}

describe("BackLink", () => {
  function setup() {
    const router = createBrowserRouter([
      { path: "/", element: <p>探す画面</p> },
      { path: "/before", element: <p>前の画面</p> },
      { path: "/detail", element: <BackLink /> },
    ]);
    render(<RouterProvider router={router} />);
    return router;
  }

  // UI-47
  it("ひとつ前の画面に戻る", async () => {
    openDirectly("/before");
    const router = setup();
    await router.navigate("/detail");
    await userEvent.click(await screen.findByRole("button", { name: "← 戻る" }));
    expect(await screen.findByText("前の画面")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/before");
  });

  // UI-47
  it("URL を直接開いたときは、探す画面(S-3)へ移る", async () => {
    openDirectly("/detail");
    const router = setup();
    await userEvent.click(await screen.findByRole("button", { name: "← 戻る" }));
    expect(await screen.findByText("探す画面")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("書く画面の「キャンセル」", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    vi.spyOn(api.auth, "me").mockResolvedValue({ id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false });
    vi.spyOn(api.events, "get").mockResolvedValue(EVENT);
    vi.spyOn(api, "categories").mockResolvedValue([{ id: 1, slug: "programming", name: "プログラミング" }]);
  });

  // UI-52
  it.each(["/events/12/edit", "/settings/profile"])("URL を直接開いたときも、探す画面(S-3)へ移る：%s", async (path) => {
    openDirectly(path);
    const router = createBrowserRouter(routes);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "キャンセル" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
