// カレンダーの画面(docs/テスト設計/05_画面の部品.md 段階7 UI-40〜UI-44、受け入れ条件 AC-7)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError, type CalendarItem, type Me } from "../api/types";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";
import { toCalendarEvent } from "../lib/calendar-event";

configure({ asyncUtilTimeout: 5000 });

const TARO: Me = { id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };

function item(overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id: "12",
    title: "React 入門ハンズオン",
    // 日本時間で 2027-01-10 0:00〜1:00(UTC では前の日の 15:00)
    startsAt: "2027-01-09T15:00:00.000Z",
    endsAt: "2027-01-09T16:00:00.000Z",
    status: "PUBLISHED",
    role: "NONE",
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  vi.spyOn(api.auth, "me").mockResolvedValue(TARO);
});
afterEach(() => {
  vi.restoreAllMocks();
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
  return router;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("カレンダーに出す形", () => {
  // UI-40(AC-7-3)
  it("申し込み・主催を文字でも示し、中止・下書きを書き添える", () => {
    expect(toCalendarEvent(item({ role: "REGISTERED" }))).toEqual({
      id: "12",
      title: "✓ React 入門ハンズオン",
      start: "2027-01-09T15:00:00.000Z",
      end: "2027-01-09T16:00:00.000Z",
      color: "#047857",
    });
    expect(toCalendarEvent(item({ role: "REGISTERED", status: "CANCELED" })).title).toBe("✓ 【中止】React 入門ハンズオン");
    expect(toCalendarEvent(item({ role: "ORGANIZER", status: "DRAFT" }))).toMatchObject({
      title: "★主催 【下書き】React 入門ハンズオン",
      color: "#6d28d9",
    });
    expect(toCalendarEvent(item())).toMatchObject({ title: "React 入門ハンズオン", color: "#4f46e5" });
  });
});

describe("カレンダーの画面", () => {
  // UI-41(AC-7-2)
  it("日本時間の 1月10日 0:00 に始まるイベントは、1月10日のマスに出る", async () => {
    const calendar = vi.spyOn(api, "calendar").mockResolvedValue({ items: [item()], truncated: false });
    open("/calendar?date=2027-01-01");
    const title = await screen.findByText("React 入門ハンズオン");
    expect(title.closest("[data-date]")?.getAttribute("data-date")).toBe("2027-01-10");
    // 期間は、日本時間の 12/27 0:00〜2/7 0:00 を UTC にしたもの
    expect(calendar).toHaveBeenCalledWith("2026-12-26T15:00:00.000Z", "2027-02-06T15:00:00.000Z", "all");
  });

  // UI-42(AC-7-3)
  it("自分の予定では、凡例を出し、自分の予定だけを頼む", async () => {
    const calendar = vi.spyOn(api, "calendar").mockResolvedValue({
      items: [item({ id: "1", role: "REGISTERED" }), item({ id: "2", role: "ORGANIZER", title: "読書会" })],
      truncated: false,
    });
    open("/calendar?date=2027-01-01&scope=mine");
    expect(await screen.findByText("✓ React 入門ハンズオン")).toBeInTheDocument();
    expect(screen.getByText("★主催 読書会")).toBeInTheDocument();
    expect(screen.getByText("✓ 申し込み済み")).toBeInTheDocument();
    expect(screen.getByText("★ 主催")).toBeInTheDocument();
    expect(calendar.mock.calls.every((call) => call[2] === "mine")).toBe(true);
  });

  // UI-43(機能定義書 07 5章。段階6の確認で見つかった、くり返し読み込んで止まる件)
  it("読み込めなかったら、くり返さずに文言と再読み込みのボタンを出す", async () => {
    const calendar = vi
      .spyOn(api, "calendar")
      .mockRejectedValue(new ApiError(503, "SERVICE_UNAVAILABLE", "止まっています"));
    open("/calendar?date=2027-01-01");
    expect(await screen.findByRole("alert")).toHaveTextContent("カレンダーを読み込めませんでした");
    // 少し待っても、呼び続けない(描き始めの分の2回まで)
    await wait(500);
    expect(calendar.mock.calls.length).toBeLessThanOrEqual(2);
    expect(screen.queryByText("読み込み中…")).not.toBeInTheDocument();

    calendar.mockResolvedValue({ items: [item()], truncated: false });
    await userEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(await screen.findByText("React 入門ハンズオン")).toBeInTheDocument();
    expect(screen.queryByText("カレンダーを読み込めませんでした")).not.toBeInTheDocument();
  });

  // UI-43
  it("期間の指定を断られたら、今月に戻して読み直す", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-15T03:00:00.000Z") });
    try {
      // 1999年の期間は断り、ほかは返す
      const calendar = vi
        .spyOn(api, "calendar")
        .mockImplementation((from) =>
          from.startsWith("199")
            ? Promise.reject(new ApiError(400, "BAD_REQUEST", "カレンダーの期間の指定が正しくありません"))
            : Promise.resolve({ items: [], truncated: false }),
        );
      const router = open("/calendar?date=1999-01-01");
      // 2027年3月(日本時間)の月の表示: 2/28〜4/11
      await waitFor(() => expect(calendar).toHaveBeenCalledWith("2027-02-27T15:00:00.000Z", "2027-04-10T15:00:00.000Z", "all"));
      await waitFor(() => expect(router.state.location.search).toContain("date=2027-03-01"));
      expect(screen.queryByText("カレンダーを読み込めませんでした")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // UI-43
  it("今月に戻しても断られたら、くり返さずに読み込めなかったと出す", async () => {
    const calendar = vi
      .spyOn(api, "calendar")
      .mockRejectedValue(new ApiError(400, "BAD_REQUEST", "カレンダーの期間の指定が正しくありません"));
    open("/calendar?date=1999-01-01");
    expect(await screen.findByRole("alert")).toHaveTextContent("カレンダーを読み込めませんでした");
    await wait(500);
    // 描き始めの2回と、今月に戻したあとの1回
    expect(calendar.mock.calls.length).toBeLessThanOrEqual(3);
  });

  // UI-44
  it("多すぎたら、週の表示か探す画面を勧める", async () => {
    vi.spyOn(api, "calendar").mockResolvedValue({ items: [item()], truncated: true });
    open("/calendar?date=2027-01-01");
    expect(await screen.findByRole("alert")).toHaveTextContent("表示しきれないイベントがあります。週の表示か、探す画面をお使いください");
  });

  // UI-68(CR-011)。2027年3月17日(水)を今日とする。今日の週は 3/14〜3/20
  describe("「週」を押したときに出す週", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-17T03:00:00.000Z") });
      vi.spyOn(api, "calendar").mockResolvedValue({ items: [], truncated: false });
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const press = async (role: "button" | "tab", name: string) => userEvent.click(await screen.findByRole(role, { name }));
    const urlDate = (router: ReturnType<typeof open>, date: string, view: string | null) =>
      waitFor(() => {
        const query = new URLSearchParams(router.state.location.search);
        expect([query.get("view"), query.get("date")]).toEqual([view, date]);
      });

    it("開いてすぐ押すと、今日の週を出す", async () => {
      const router = open("/calendar");
      await urlDate(router, "2027-03-01", null);
      await press("tab", "週");
      await urlDate(router, "2027-03-14", "week");
    });

    it("今月の URL から開き直したあとでも、今日の週を出す", async () => {
      const router = open("/calendar?date=2027-03-01");
      await press("tab", "週");
      await urlDate(router, "2027-03-14", "week");
    });

    it("「自分の予定」に切り替えたあとでも、今日の週を出す", async () => {
      const router = open("/calendar");
      await urlDate(router, "2027-03-01", null);
      await press("button", "自分の予定");
      await waitFor(() => expect(router.state.location.search).toContain("scope=mine"));
      await press("tab", "週");
      await urlDate(router, "2027-03-14", "week");
    });

    it("次の月へ移って戻ったあとでも、今日の週を出す", async () => {
      const router = open("/calendar");
      await press("button", "次");
      await urlDate(router, "2027-04-01", null);
      await press("button", "前");
      await urlDate(router, "2027-03-01", null);
      await press("tab", "週");
      await urlDate(router, "2027-03-14", "week");
    });

    it("ほかの月を見ているときは、その月の最初の週を出す", async () => {
      const router = open("/calendar");
      await press("button", "次");
      await urlDate(router, "2027-04-01", null);
      await press("tab", "週");
      await urlDate(router, "2027-03-28", "week");
    });

    it("もう週の表示なら、「週」を押しても、見ている週のまま", async () => {
      const router = open("/calendar?view=week&date=2027-03-07");
      await urlDate(router, "2027-03-07", "week");
      await press("tab", "週");
      await wait(100);
      await urlDate(router, "2027-03-07", "week");
    });
  });

  // UI-69(CR-012)。FullCalendar が描くボタンの説明。文は画面設計 4.1
  describe("ボタンの説明", () => {
    beforeEach(() => {
      vi.spyOn(api, "calendar").mockResolvedValue({ items: [], truncated: false });
    });
    const button = (name: string) => screen.findByRole("button", { name });

    it("マウスを当てると出て、別のボタンに移ると替わり、離れると消える", async () => {
      const user = userEvent.setup();
      open("/calendar?date=2027-01-01");
      await user.hover(await button("前"));
      expect(screen.getByRole("tooltip")).toHaveTextContent("前の月へ移ります");
      await user.hover(await button("次"));
      expect(screen.getByRole("tooltip")).toHaveTextContent("次の月へ移ります");
      await user.hover(screen.getByRole("tab", { name: "週" }));
      expect(screen.getByRole("tooltip")).toHaveTextContent("1週間分を時間ごとに見ます。今月からは、今日の週が出ます");
      await user.hover(screen.getByRole("heading", { level: 1 }));
      expect(screen.queryByRole("tooltip")).toBeNull();
      await user.hover(await button("自分の予定"));
      expect(screen.getByRole("tooltip")).toHaveTextContent("自分が申し込んだものと、主催するものだけを出します");
    });

    it("週の表示では「週」の文になり、読み上げソフトにも伝わる", async () => {
      open("/calendar?view=week&date=2027-01-10");
      expect(await button("前")).toHaveAccessibleDescription("前の週へ移ります");
      expect(await button("次")).toHaveAccessibleDescription("次の週へ移ります");
      expect(await button("今日")).toHaveAccessibleDescription("今日を含む週に戻ります");
      expect(screen.getByRole("tab", { name: "月" })).toHaveAccessibleDescription("1か月分を表で見ます");
    });

    it("キーボードで選ぶと出て、Esc で消える", async () => {
      open("/calendar?date=2027-01-01");
      await button("前");
      (await button("自分の予定")).focus();
      await userEvent.tab();
      expect(await button("前")).toHaveFocus();
      expect(screen.getByRole("tooltip")).toHaveTextContent("前の月へ移ります");
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("tooltip")).toBeNull();
      expect(await button("前")).toHaveFocus();
    });

    it("押せない「今日」でも、当てると理由と一緒に出る", async () => {
      open("/calendar");
      const today = await button("今日");
      await waitFor(() => expect(today).toHaveAccessibleDescription("今日を含む月に戻ります（いま表示しています）"));
      expect(today).toBeDisabled();
      expect(today).toHaveClass("pointer-events-none");
      // 押せないボタンの上の動きは、外側の部品に届く。場所で見分ける
      vi.spyOn(today, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 40, 30));
      fireEvent.pointerMove(today.parentElement!, { pointerType: "mouse", clientX: 110, clientY: 60 });
      expect(screen.getByRole("tooltip")).toHaveTextContent("今日を含む月に戻ります（いま表示しています）");
      fireEvent.pointerMove(today.parentElement!, { pointerType: "mouse", clientX: 300, clientY: 60 });
      expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("指で触れたとき(スマートフォン)は出さない", async () => {
      open("/calendar?date=2027-01-01");
      await userEvent.pointer({ keys: "[TouchA]", target: await button("次") });
      expect(screen.queryByRole("tooltip")).toBeNull();
    });
  });
});
