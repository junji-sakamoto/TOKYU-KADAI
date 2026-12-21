// イベントの詳細と作成・編集の画面(docs/テスト設計/05_画面の部品.md 段階2 UI-13〜19、受け入れ条件 AC-2)と、
// 申し込みのボタンと参加予定(段階4 UI-32〜36、受け入れ条件 AC-4)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, waitFor, within } from "@testing-library/react";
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

/**
 * その文言のエラーのお知らせ(role="alert")が出るのを待つ。
 * 詳細には、まだ作っていない質問・お知らせの欄の「読み込めませんでした」も alert で出るので、文言で選ぶ
 */
async function expectAlert(text: string) {
  await waitFor(() => expect(screen.getAllByRole("alert").map((a) => a.textContent)).toContain(text));
}

describe("申し込みのボタン(段階4)", () => {
  // UI-32(AC-4-1)
  it("確かめてから申し込み、成功したらイベントを読み直す", async () => {
    const get = vi.spyOn(api.events, "get").mockResolvedValue(event());
    const register = vi.spyOn(api.registrations, "register").mockResolvedValue({ registeredCount: 4, remainingSeats: 26 });
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "申し込む" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("『React 入門ハンズオン』に申し込みますか？");
    expect(get).toHaveBeenCalledTimes(1);
    await user.click(within(dialog).getByRole("button", { name: "申し込む" }));
    expect(await screen.findByRole("status")).toHaveTextContent("参加が確定しました");
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith("12");
    // 席の数は、返事を待たずに変えず、読み直した値で出す
    expect(get).toHaveBeenCalledTimes(2);
  });

  // UI-33(AC-4-4)
  it("申し込めなかったら理由を出し、読み直して「申し込む」を押せなくする", async () => {
    vi.spyOn(api.events, "get")
      .mockResolvedValueOnce(event({ registeredCount: 29, remainingSeats: 1, availability: "FEW_LEFT" }))
      .mockResolvedValue(event({ registeredCount: 30, remainingSeats: 0, availability: "FULL" }));
    vi.spyOn(api.registrations, "register").mockRejectedValue(
      new ApiError(409, "EVENT_FULL", "満席になったため申し込めませんでした"),
    );
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "申し込む" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "申し込む" }));
    await expectAlert("満席になったため申し込めませんでした");
    // 断られたらダイアログを閉じる(画面設計 13章)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("満席のため申し込めません")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "申し込む" })).toBeDisabled();
  });

  // UI-33
  it("サーバーにつながらないときは、ダイアログを開いたままにして、もう一度押せる", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    const register = vi.spyOn(api.registrations, "register").mockRejectedValue(new TypeError("Failed to fetch"));
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "申し込む" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "申し込む" }));
    await expectAlert("サーバーにつながりません。時間をおいて、もう一度お試しください");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "申し込む" })).toBeEnabled());
    expect(register).toHaveBeenCalledTimes(1);
  });

  // UI-34
  it("キャンセルを断られたら、サーバーの文言を出す", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ isRegistered: true }));
    vi.spyOn(api.registrations, "cancel").mockRejectedValue(
      new ApiError(409, "DEADLINE_PASSED", "開始したイベントはキャンセルできません"),
    );
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "キャンセルする" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "キャンセルする" }));
    await expectAlert("開始したイベントはキャンセルできません");
  });

  // UI-35
  it.each<[string, Partial<EventItem>, string[], string[]]>([
    ["申し込み済み", { isRegistered: true }, ["✓ 申し込み済みです"], ["キャンセルする"]],
    ["主催者", { isOrganizer: true }, [], []],
    ["申し込み済みで中止", { isRegistered: true, status: "CANCELED", availability: "CANCELED" }, ["申し込んでいましたが、このイベントは中止になりました。"], []],
  ])("申し込みの欄は状態で変わる：%s", async (_label, overrides, texts, buttons) => {
    vi.spyOn(api.events, "get").mockResolvedValue(event(overrides));
    open("/events/12");
    await screen.findByRole("heading", { level: 1, name: "React 入門ハンズオン" });
    for (const text of texts) expect(screen.getByText(text)).toBeInTheDocument();
    for (const name of buttons) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "申し込む" })).toBeNull();
  });
});

describe("S-6 自分の参加予定(段階4)", () => {
  // UI-36(AC-4-7)
  it("「これから」「過去」を切り替えると、その時期で読む。中止のイベントには「中止」の札", async () => {
    const mine = vi.spyOn(api.registrations, "mine").mockImplementation((tab) =>
      Promise.resolve({
        items: tab === "upcoming" ? [event({ status: "CANCELED", availability: "CANCELED", isRegistered: true })] : [],
        nextCursor: null,
      }),
    );
    const { user, router } = open("/me/registrations");
    const card = (await screen.findByRole("link", { name: "React 入門ハンズオン" })).closest("article") ?? document.body;
    expect(within(card as HTMLElement).getByText("中止")).toBeInTheDocument();
    expect(mine).toHaveBeenLastCalledWith("upcoming", null);
    await user.click(screen.getByRole("tab", { name: "過去" }));
    expect(await screen.findByText("申し込んだイベントはありません")).toBeInTheDocument();
    expect(mine).toHaveBeenLastCalledWith("past", null);
    expect(router.state.location.search).toBe("?tab=past");
  });
});
