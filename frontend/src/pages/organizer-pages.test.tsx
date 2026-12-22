// 主催するイベントと、参加者と数字の画面(docs/テスト設計/05_画面の部品.md 段階5 UI-37〜39、受け入れ条件 AC-5)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError, type EventItem, type Me } from "../api/types";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";

// 本物の形の呼び出しを土台にする(まだ作っていない機能は NOT_IMPLEMENTED を返し、画面は止まらない)
vi.mock("../api", async () => ({ api: (await import("./../api/real-api")).api }));

configure({ asyncUtilTimeout: 5000 });

const TARO: Me = { id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };

/** 太郎が主催する公開中のイベント */
function event(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "12",
    title: "React 入門ハンズオン",
    description: "説明",
    category: { id: 1, slug: "programming", name: "プログラミング" },
    tags: [],
    organizer: { id: "1", displayName: "太郎" },
    status: "PUBLISHED",
    availability: "OPEN",
    startsAt: "2099-01-10T01:00:00.000Z",
    endsAt: "2099-01-10T03:00:00.000Z",
    deadlineAt: "2099-01-10T01:00:00.000Z",
    format: "VENUE",
    venue: "会場",
    onlineUrl: null,
    capacity: 10,
    registeredCount: 1,
    remainingSeats: 9,
    isOrganizer: true,
    isRegistered: false,
    createdAt: "2098-12-20T05:00:00.000Z",
    questionCount: 0,
    canAnnounce: true,
    feedback: null,
    ...overrides,
  };
}

const COUNTS = { draft: 1, published: 2, canceled: 0, ended: 3 };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  vi.spyOn(api.auth, "me").mockResolvedValue(TARO);
});
// テストの中で差し替える、ダウンロードの URL を作る関数(jsdom にはない)。終わったら元に戻す
const originalUrl = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(URL, originalUrl);
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

describe("主催するイベント(S-7)", () => {
  // UI-37(AC-5-1)
  it("最初は「公開中」で読み、タブに件数が出る。タブを切り替えると、そのタブで読む", async () => {
    const events = vi.spyOn(api.organizer, "events").mockImplementation((tab) =>
      Promise.resolve({
        items: tab === "draft" ? [event({ id: "13", title: "下書きのイベント", status: "DRAFT" })] : [event()],
        nextCursor: null,
        counts: COUNTS,
      }),
    );
    const { user, router } = open("/me/events");
    expect(await screen.findByRole("link", { name: "React 入門ハンズオン" })).toBeInTheDocument();
    expect(events).toHaveBeenLastCalledWith("published", null);
    expect(screen.getByRole("tab", { name: "公開中2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "下書き1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "終了3" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "下書き1" }));
    expect(await screen.findByRole("link", { name: "下書きのイベント" })).toBeInTheDocument();
    expect(events).toHaveBeenLastCalledWith("draft", null);
    expect(router.state.location.search).toBe("?tab=draft");
  });
});

describe("参加者と数字(S-8)", () => {
  beforeEach(() => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    vi.spyOn(api.organizer, "participants").mockResolvedValue({
      registered: [{ user: { id: "5", displayName: "鈴木一郎" }, registeredAt: "2099-01-02T04:05:00.000Z", canceledAt: null }],
      canceled: [],
    });
    vi.spyOn(api.organizer, "stats").mockResolvedValue({
      registeredCount: 1,
      canceledCount: 0,
      capacity: 10,
      fillRate: 10,
      daily: [{ date: "2099-01-02", count: 1 }],
    });
  });

  // UI-38(AC-5-3)
  it("「CSV で書き出す」で、受け取ったファイルを作り直さずに、名前を付けてダウンロードさせる", async () => {
    const blob = new Blob(["\uFEFF表示名\r\n"], { type: "text/csv;charset=utf-8" });
    const csv = vi.spyOn(api.organizer, "csv").mockResolvedValue(blob);
    const createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>(() => "blob:participants");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const downloads: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ href: this.href, download: this.download });
    });

    const { user } = open("/me/events/12");
    await user.click(await screen.findByRole("button", { name: /CSV で書き出す/ }));
    expect(csv).toHaveBeenCalledWith("12");
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(downloads).toEqual([{ href: "blob:participants", download: "participants-12.csv" }]);
  });

  // UI-39(AC-5-5)
  it("主催者でなければ、サーバーの理由を出し、数字と表は出さない", async () => {
    vi.spyOn(api.organizer, "participants").mockRejectedValue(
      new ApiError(403, "FORBIDDEN", "この操作は主催者だけができます"),
    );
    open("/me/events/12");
    expect(await screen.findByRole("alert")).toHaveTextContent("この操作は主催者だけができます");
    expect(screen.queryByText("鈴木一郎")).not.toBeInTheDocument();
    expect(screen.queryByText("日ごとの申込数")).not.toBeInTheDocument();
  });
});
