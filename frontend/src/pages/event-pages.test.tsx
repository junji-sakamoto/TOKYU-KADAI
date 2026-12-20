// イベントの詳細と作成・編集の画面(docs/テスト設計/05_画面の部品.md 段階2 UI-13〜19、受け入れ条件 AC-2)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, within } from "@testing-library/react";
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

/** 公開中のイベント(主催者は太郎ではない人) */
function event(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "12",
    title: "React 入門ハンズオン",
    description: "はじめて React を触る人向けの勉強会です。",
    category: { id: 1, slug: "programming", name: "プログラミング" },
    tags: ["react"],
    organizer: { id: "2", displayName: "花子" },
    status: "PUBLISHED",
    availability: "OPEN",
    startsAt: "2099-01-10T01:00:00.000Z",
    endsAt: "2099-01-10T03:00:00.000Z",
    deadlineAt: "2099-01-10T01:00:00.000Z",
    format: "VENUE",
    venue: "渋谷〇〇ビル 5F",
    onlineUrl: null,
    capacity: 30,
    registeredCount: 3,
    remainingSeats: 27,
    isOrganizer: false,
    isRegistered: false,
    createdAt: "2098-12-20T05:00:00.000Z",
    questionCount: 0,
    canAnnounce: false,
    feedback: null,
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
  return { router, user: userEvent.setup() };
}

/** 詳細の中の、主催者の操作のボタン */
const organizerButtons = () =>
  ["直す", "中止する", "削除"].filter(
    (name) => screen.queryByRole("button", { name }) ?? screen.queryByRole("link", { name }),
  );

describe("S-4 イベントの詳細", () => {
  // UI-13(AC-2-5)
  it("主催者でない人には「直す」「中止する」「削除」が出ない。主催者には出る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    open("/events/12");
    await screen.findByRole("heading", { level: 1, name: "React 入門ハンズオン" });
    expect(organizerButtons()).toEqual([]);
  });

  it("主催者には「直す」「中止する」「削除」が出る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ isOrganizer: true, registeredCount: 0, remainingSeats: 30 }));
    open("/events/12");
    await screen.findByRole("heading", { level: 1, name: "React 入門ハンズオン" });
    expect(organizerButtons()).toEqual(["直す", "中止する", "削除"]);
  });

  // UI-14(AC-2-10)
  it("タイトルと説明の HTML は文字のまま出る", async () => {
    const script = "<script>alert(1)</script>";
    vi.spyOn(api.events, "get").mockResolvedValue(event({ title: script, description: script }));
    open("/events/12");
    expect(await screen.findByRole("heading", { level: 1, name: script })).toBeInTheDocument();
    expect(document.querySelector("main script")).toBeNull();
  });

  // UI-15(AC-2-4)
  it("日をまたぐイベントは、終わりの日付も出る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(
      event({ startsAt: "2099-01-10T14:30:00.000Z", endsAt: "2099-01-10T15:30:00.000Z", deadlineAt: "2099-01-10T14:30:00.000Z" }),
    );
    open("/events/12");
    expect(await screen.findByText(/1月10日\(土\) 23:30〜1月11日\(日\) 0:30/)).toBeInTheDocument();
  });

  // UI-16(AC-2-1)
  it("下書きを、確かめてから公開する", async () => {
    const draft = event({ isOrganizer: true, status: "DRAFT", registeredCount: 0, remainingSeats: 30 });
    vi.spyOn(api.events, "get").mockResolvedValue(draft);
    const publish = vi.spyOn(api.events, "publish").mockResolvedValue({ ...draft, status: "PUBLISHED" });
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "公開する" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "公開する" }));
    expect(await screen.findByRole("status")).toHaveTextContent("公開しました");
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith("12");
  });

  // UI-17(AC-2-2)
  it("見つからないイベントは「イベントが見つかりません」", async () => {
    vi.spyOn(api.events, "get").mockRejectedValue(new ApiError(404, "NOT_FOUND", "見つかりません"));
    open("/events/99");
    expect(await screen.findByRole("heading", { level: 1, name: "イベントが見つかりません" })).toBeInTheDocument();
  });
});

describe("S-5 イベントの編集", () => {
  function openEdit() {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ isOrganizer: true }));
    vi.spyOn(api, "categories").mockResolvedValue([{ id: 1, slug: "programming", name: "プログラミング" }]);
    return open("/events/12/edit");
  }

  // UI-18(AC-2-6)
  it("サーバーが返した項目ごとの文言を、その欄の下に出す", async () => {
    const message = "定員は、今の参加者数（3人）より少なくできません";
    vi.spyOn(api.events, "update").mockRejectedValue(
      new ApiError(409, "CAPACITY_TOO_SMALL", message, { capacity: [message] }),
    );
    const { user } = openEdit();
    await user.click(await screen.findByRole("button", { name: "保存する" }));
    const capacity = await screen.findByLabelText(/^定員/);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(capacity).toHaveAttribute("aria-invalid", "true");
  });

  // UI-19
  it("直せない状態のときは、サーバーの文言を出す(申し込みの文言にしない)", async () => {
    vi.spyOn(api.events, "update").mockRejectedValue(
      new ApiError(409, "EVENT_NOT_OPEN", "開始したイベント、中止したイベントは直せません"),
    );
    const { user } = openEdit();
    await user.click(await screen.findByRole("button", { name: "保存する" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("開始したイベント、中止したイベントは直せません");
  });
});
