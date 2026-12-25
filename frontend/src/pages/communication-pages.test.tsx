// やり取りの画面(docs/テスト設計/05_画面の部品.md 段階8 UI-53〜64、画面設計 16章、受け入れ条件 AC-8)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError, type EventItem, type Inquiry, type InquiryDetail, type Me, type Question } from "../api/types";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";

configure({ asyncUtilTimeout: 5000 });

const SCRIPT = "<script>alert(1)</script>";
const TARO: Me = { id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };
const HANAKO = { id: "2", displayName: "花子" };

/** 太郎が見る、花子の公開中のイベント */
function event(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "12",
    title: "React 入門ハンズオン",
    description: "説明",
    category: { id: 1, slug: "programming", name: "プログラミング" },
    tags: [],
    organizer: HANAKO,
    status: "PUBLISHED",
    availability: "OPEN",
    startsAt: "2099-01-10T01:00:00.000Z",
    endsAt: "2099-01-10T03:00:00.000Z",
    deadlineAt: "2099-01-10T01:00:00.000Z",
    format: "VENUE",
    venue: "会場",
    onlineUrl: null,
    capacity: 10,
    registeredCount: 2,
    remainingSeats: 8,
    isOrganizer: false,
    isRegistered: false,
    createdAt: "2098-12-20T05:00:00.000Z",
    questionCount: 0,
    canAnnounce: false,
    feedback: null,
    ...overrides,
  };
}
const mine = (overrides: Partial<EventItem> = {}) => event({ isOrganizer: true, canAnnounce: true, ...overrides });

function question(overrides: Partial<Question> = {}): Question {
  return { id: "3", body: "駐車場はありますか？", author: HANAKO, answer: null, answeredAt: null, createdAt: "2098-12-21T05:00:00.000Z", canDelete: false, ...overrides };
}

function inquiry(overrides: Partial<InquiryDetail> = {}): InquiryDetail {
  return {
    id: "5",
    category: "BUG",
    subject: "表示されない",
    body: "スマートフォンで…",
    status: "OPEN",
    author: { id: "1", displayName: "太郎" },
    hasNewReply: false,
    createdAt: "2098-12-21T05:00:00.000Z",
    lastReplyAt: null,
    replies: [],
    ...overrides,
  };
}
const page = <T,>(...items: T[]) => ({ items, nextCursor: null });

beforeEach(() => {
  // jsdom には、見えている所まで来たかを調べる機能がない。続きはボタンで読む
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  vi.spyOn(api.auth, "me").mockResolvedValue(TARO);
  vi.spyOn(api.questions, "list").mockResolvedValue(page());
  vi.spyOn(api.announcements, "list").mockResolvedValue([]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** before を渡すと、ひとつ前にその画面を開いていたことにする */
function open(path: string, before?: string) {
  const router = createMemoryRouter(routes, { initialEntries: before ? [before, path] : [path] });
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
const questions = async () => within(await screen.findByRole("region", { name: /^質問/ }));

describe("質問(S-4)", () => {
  // UI-53(AC-8-1)
  it("「主催者に質問する」で欄が開き、送ると閉じる。空なら送らない", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    const ask = vi.spyOn(api.questions, "ask").mockResolvedValue(question());
    const { user } = open("/events/12");
    await user.click(await (await questions()).findByRole("button", { name: "主催者に質問する" }));
    await user.click(screen.getByRole("button", { name: "質問する" }));
    expect(await screen.findByText("質問を入力してください")).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: /主催者に質問する/ }), " 駐車場はありますか？ ");
    await user.click(screen.getByRole("button", { name: "質問する" }));
    expect(await screen.findByText("質問を送りました")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledExactlyOnceWith("12", "駐車場はありますか？");
    expect(screen.queryByRole("textbox", { name: /主催者に質問する/ })).toBeNull();
  });

  // UI-54
  it("断られたら、サーバーの文言を出し、書いた内容は残す", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    const message = "このイベントは終わったか中止になったため、送れません";
    vi.spyOn(api.questions, "ask").mockRejectedValue(new ApiError(409, "EVENT_NOT_OPEN", message));
    const { user } = open("/events/12");
    await user.click(await (await questions()).findByRole("button", { name: "主催者に質問する" }));
    await user.type(screen.getByRole("textbox", { name: /主催者に質問する/ }), "質問");
    await user.click(screen.getByRole("button", { name: "質問する" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /主催者に質問する/ })).toHaveValue("質問");
  });

  // UI-55
  it("件数はイベントの数を出し、続きは20件ずつ読む", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ questionCount: 21 }));
    const list = vi.spyOn(api.questions, "list").mockImplementation((_id, cursor) =>
      Promise.resolve(cursor ? page(question({ id: "21", body: "21番目" })) : { items: [question()], nextCursor: "n" }),
    );
    const { user } = open("/events/12");
    expect(await screen.findByRole("heading", { name: "質問（21件）" })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "続きを読み込む" }));
    expect(await screen.findByText("21番目")).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith("12", "n");
  });

  // UI-56
  it.each([
    ["主催者", mine()],
    ["終わったイベント", event({ availability: "ENDED" })],
    ["中止のイベント", event({ status: "CANCELED", availability: "CANCELED" })],
  ])("%sでは、質問を書くボタンを出さない", async (_label, e) => {
    vi.spyOn(api.events, "get").mockResolvedValue(e);
    open("/events/12");
    expect(await screen.findByText("まだ質問はありません")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "主催者に質問する" })).toBeNull();
  });

  // UI-57(AC-8-1、AC-8-3)
  it("主催者は答えられる。書きかけの「キャンセル」は確かめ、閉じたら入力を残さない", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(mine({ questionCount: 1 }));
    vi.spyOn(api.questions, "list").mockResolvedValue(page(question({ canDelete: true })));
    const answer = vi.spyOn(api.questions, "answer").mockResolvedValue(question({ answer: "あります" }));
    const { user } = open("/events/12");
    await user.click(await screen.findByRole("button", { name: "答える" }));
    await user.type(screen.getByRole("textbox", { name: /答え/ }), "書きかけ");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    await user.click(within(await screen.findByRole("dialog", { hidden: true })).getByRole("button", { name: "閉じる", hidden: true }));
    await user.click(await screen.findByRole("button", { name: "答える" }));
    expect(screen.getByRole("textbox", { name: /答え/ })).toHaveValue("");

    vi.spyOn(api.questions, "list").mockResolvedValue(page(question({ answer: "あります", canDelete: true })));
    await user.type(screen.getByRole("textbox", { name: /答え/ }), "あります");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(answer).toHaveBeenCalledExactlyOnceWith("3", "あります");
    // 直すときは、今の答えが入っている
    await user.click(await screen.findByRole("button", { name: "答えを直す" }));
    expect(screen.getByRole("textbox", { name: /答え/ })).toHaveValue("あります");
  });

  it("「消す」は、消せる質問にだけ出る。主催者でない人に「答える」は出ない", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    vi.spyOn(api.questions, "list").mockResolvedValue(page(question(), question({ id: "4", canDelete: true })));
    open("/events/12");
    expect(await screen.findAllByRole("button", { name: "消す" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "答える" })).toBeNull();
  });
});

describe("お知らせ(S-4、S-15)", () => {
  // UI-58(AC-8-5)
  it("申し込んでいない人には、欄を出さず、読みにも行かない", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    open("/events/12");
    await questions();
    expect(screen.queryByRole("heading", { name: "お知らせ" })).toBeNull();
    expect(api.announcements.list).not.toHaveBeenCalled();
  });

  it("キャンセルしたあとは、お知らせの欄を消し、読み直しにも行かない", async () => {
    let registered = true;
    vi.spyOn(api.events, "get").mockImplementation(() => Promise.resolve(event({ isRegistered: registered })));
    vi.spyOn(api.registrations, "cancel").mockImplementation(() => {
      registered = false;
      return Promise.resolve({ registeredCount: 1, remainingSeats: 9 });
    });
    const { user } = open("/events/12");
    expect(await screen.findByText("まだお知らせはありません")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キャンセルする" }));
    await user.click(within(await screen.findByRole("dialog", { hidden: true })).getByRole("button", { name: "キャンセルする", hidden: true }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "お知らせ" })).toBeNull());
    expect(api.announcements.list).toHaveBeenCalledOnce();
  });

  // UI-59
  it.each([
    ["下書き", mine({ status: "DRAFT", canAnnounce: false, registeredCount: 0 }), "まだ公開していません"],
    ["終わった", mine({ availability: "ENDED", canAnnounce: false }), "終わったか中止のイベントです"],
    ["申し込み0人", mine({ registeredCount: 0 }), "申し込み中の人がいません"],
  ])("%sイベントでは「お知らせを送る」を押せず、理由を出す。URL を開いても送れない", async (_label, e, reason) => {
    vi.spyOn(api.events, "get").mockResolvedValue(e);
    const { router } = open("/events/12");
    expect(await screen.findByRole("button", { name: "お知らせを送る" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "お知らせを送る" })).toHaveAccessibleDescription(expect.stringContaining(reason));
    await router.navigate("/events/12/announcements/new");
    expect(await screen.findByRole("button", { name: "送る" })).toHaveAccessibleDescription(reason);
    expect(screen.getByRole("button", { name: "送る" })).toBeDisabled();
  });

  // UI-60(AC-8-4)
  it("確かめてから送り、送った人数を出して S-4 に戻る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(mine());
    const send = vi
      .spyOn(api.announcements, "send")
      .mockResolvedValue({ id: "1", title: "持ち物", body: "PC", recipientCount: 2, createdAt: "2098-12-21T05:00:00.000Z" });
    const { user, router } = open("/events/12/announcements/new");
    await user.type(await screen.findByRole("textbox", { name: /題/ }), "持ち物");
    await user.type(screen.getByRole("textbox", { name: /本文/ }), "PC");
    await user.click(screen.getByRole("button", { name: "送る" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    expect(dialog).toHaveTextContent("申し込み中の 2人に");
    expect(send).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "送る", hidden: true }));
    expect(await screen.findByText("お知らせを送りました（2人）")).toBeInTheDocument();
    expect(send).toHaveBeenCalledExactlyOnceWith("12", { title: "持ち物", body: "PC" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/events/12"));
  });

  it("主催者でない人が URL を開いたら「見つかりません」", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event());
    open("/events/12/announcements/new");
    expect(await screen.findByText(/見つかりません/)).toBeInTheDocument();
  });
});

describe("問い合わせ(S-16〜S-18)", () => {
  // UI-61(AC-8-6)
  it("送ると S-17 へ移る。種類を選ばなければ送らない。新しい返信の札が出る", async () => {
    vi.spyOn(api.inquiries, "mine").mockResolvedValue(page<Inquiry>(inquiry({ hasNewReply: true, status: "IN_PROGRESS" })));
    vi.spyOn(api.inquiries, "get").mockResolvedValue(inquiry({ id: "6" }));
    const create = vi.spyOn(api.inquiries, "create").mockResolvedValue(inquiry({ id: "6" }));
    const { user, router } = open("/inquiries");
    expect(await screen.findByText("新しい返信")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.type(screen.getByRole("textbox", { name: /題/ }), "題");
    await user.type(screen.getByRole("textbox", { name: /本文/ }), "本文");
    await user.click(screen.getByRole("button", { name: "送る" }));
    expect(await screen.findByText("種類を選んでください")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByRole("combobox", { name: /種類/ }), "BUG");
    await user.click(screen.getByRole("button", { name: "送る" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/inquiries/6"));
    expect(create).toHaveBeenCalledExactlyOnceWith({ category: "BUG", subject: "題", body: "本文" });
  });

  // UI-62(AC-8-7、AC-8-8)
  it("本人には状態の欄を出さない。完了なら、返信のボタンの代わりに案内を出す", async () => {
    vi.spyOn(api.inquiries, "get").mockResolvedValue(
      inquiry({ status: "CLOSED", replies: [{ id: "1", fromOperator: true, author: null, body: "直しました", createdAt: "2098-12-22T05:00:00.000Z" }] }),
    );
    open("/inquiries/5");
    expect(await screen.findByText(/この問い合わせは完了しています/)).toBeInTheDocument();
    expect(screen.getByText("運営")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "返信する" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("運営者は、確かめてから完了にする", async () => {
    vi.spyOn(api.auth, "me").mockResolvedValue({ ...TARO, id: "9", isOperator: true });
    vi.spyOn(api.inquiries, "get").mockResolvedValue(inquiry());
    const setStatus = vi.spyOn(api.operator, "setStatus").mockResolvedValue(inquiry({ status: "CLOSED" }));
    const { user } = open("/inquiries/5");
    expect(await screen.findByRole("button", { name: "運営として返信する" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox"), "CLOSED");
    expect(setStatus).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "完了にする", hidden: true }));
    expect(setStatus).toHaveBeenCalledExactlyOnceWith("5", "CLOSED");
  });

  // UI-63(AC-8-7)
  it("運営者でない人が運営者の画面を開くと「見つかりません」。サーバーも呼ばない", async () => {
    const list = vi.spyOn(api.operator, "inquiries");
    open("/operator/inquiries");
    expect(await screen.findByText(/見つかりません/)).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it("運営者の一覧は「未対応」から始まり、3つのタブに件数を出す", async () => {
    vi.spyOn(api.auth, "me").mockResolvedValue({ ...TARO, id: "9", isOperator: true });
    const list = vi.spyOn(api.operator, "inquiries").mockResolvedValue({ ...page<Inquiry>(inquiry()), counts: { OPEN: 1, IN_PROGRESS: 2, CLOSED: 3 } });
    const { user } = open("/operator/inquiries");
    expect(await screen.findByRole("tab", { name: "対応中2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "未対応1" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "完了3" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith("CLOSED", null));
  });
});

describe("アンケート(S-19、S-8)", () => {
  // UI-64(AC-8-9)
  it("星を選ばなければ送らない。確かめてから送り、S-4 に戻る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ availability: "ENDED", isRegistered: true, feedback: "CAN_SEND" }));
    const send = vi.spyOn(api.feedback, "send").mockResolvedValue(undefined);
    const { user, router } = open("/events/12/feedback");
    await user.click(await screen.findByRole("button", { name: "送る" }));
    expect(await screen.findByText("星を選んでください")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "星 4（5段階）" }));
    await user.click(screen.getByRole("button", { name: "送る" }));
    await user.click(within(await screen.findByRole("dialog", { hidden: true })).getByRole("button", { name: "送る", hidden: true }));
    expect(await screen.findByText("アンケートを送りました")).toBeInTheDocument();
    expect(send).toHaveBeenCalledExactlyOnceWith("12", { rating: 4, comment: "" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/events/12"));
  });

  it.each([
    ["SENT", "このイベントのアンケートは送信済みです"],
    [null, "このイベントのアンケートは送れません"],
  ] as const)("feedback が %s なら、欄を出さず理由を出す", async (feedback, message) => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ feedback }));
    open("/events/12/feedback");
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  // UI-65(AC-8-10)
  describe("主催者の画面", () => {
    beforeEach(() => {
      vi.spyOn(api.organizer, "participants").mockResolvedValue({ registered: [], canceled: [] });
      vi.spyOn(api.organizer, "stats").mockResolvedValue({ registeredCount: 0, canceledCount: 0, capacity: 10, fillRate: 0, daily: [] });
    });

    it("終わったイベントに、平均、件数、感想を出す", async () => {
      vi.spyOn(api.events, "get").mockResolvedValue(mine({ availability: "ENDED" }));
      vi.spyOn(api.feedback, "summary").mockResolvedValue({
        count: 3,
        average: 4.3,
        distribution: { "1": 0, "2": 0, "3": 0, "4": 2, "5": 1 },
        ...page({ id: "1", rating: 4, comment: SCRIPT, createdAt: "2099-01-11T00:00:00.000Z" }),
      });
      open("/me/events/12");
      const section = within(await screen.findByRole("region", { name: "アンケート" }));
      expect(await section.findByText(/4\.3/)).toHaveTextContent("（3件）");
      expect(section.getByText(SCRIPT)).toBeInTheDocument();
      expect(section.getByText("星 4")).toBeInTheDocument();
    });

    it("0件なら「まだアンケートの回答はありません」", async () => {
      vi.spyOn(api.events, "get").mockResolvedValue(mine({ availability: "ENDED" }));
      vi.spyOn(api.feedback, "summary").mockResolvedValue({ count: 0, average: null, distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 }, items: [], nextCursor: null });
      open("/me/events/12");
      expect(await screen.findByText("まだアンケートの回答はありません")).toBeInTheDocument();
    });

    it("終わる前は、欄を出さず、読みにも行かない", async () => {
      vi.spyOn(api.events, "get").mockResolvedValue(mine());
      const summary = vi.spyOn(api.feedback, "summary");
      open("/me/events/12");
      expect(await screen.findByRole("heading", { name: /^参加者（/ })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "アンケート" })).toBeNull();
      expect(summary).not.toHaveBeenCalled();
    });
  });
});

describe("すべての画面に共通するルール(画面設計 4章)", () => {
  // UI-66
  it.each([
    ["S-15", "/events/12/announcements/new", mine()],
    ["S-19", "/events/12/feedback", event({ feedback: "CAN_SEND" })],
    ["S-16", "/inquiries", event()],
  ])("%s で書きかけのまま「戻る」と、確かめる", async (_label, path, e) => {
    vi.spyOn(api.events, "get").mockResolvedValue(e);
    vi.spyOn(api.inquiries, "mine").mockResolvedValue(page());
    const { user, router } = open(path, "/settings/profile");
    if (path === "/inquiries") await user.click(await screen.findByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.type((await screen.findAllByRole("textbox"))[0], "書きかけ");
    void router.navigate(-1);
    expect(await screen.findByText(/入力した内容は保存されません/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  // UI-67(AC-8-11)
  it("質問、答え、お知らせ、問い合わせ、返信の <script> は、文字のまま出る", async () => {
    vi.spyOn(api.events, "get").mockResolvedValue(event({ isRegistered: true }));
    vi.spyOn(api.questions, "list").mockResolvedValue(page(question({ body: SCRIPT, answer: SCRIPT })));
    vi.spyOn(api.announcements, "list").mockResolvedValue([{ id: "1", title: SCRIPT, body: SCRIPT, recipientCount: 1, createdAt: "2098-12-21T05:00:00.000Z" }]);
    vi.spyOn(api.inquiries, "get").mockResolvedValue(
      inquiry({ subject: SCRIPT, body: SCRIPT, replies: [{ id: "1", fromOperator: true, author: null, body: SCRIPT, createdAt: "2098-12-22T05:00:00.000Z" }] }),
    );
    const { router } = open("/events/12");
    await waitFor(() => expect(screen.getAllByText(SCRIPT)).toHaveLength(4));
    expect(document.querySelector("main script")).toBeNull();
    await router.navigate("/inquiries/5");
    await waitFor(() => expect(screen.getAllByText(SCRIPT)).toHaveLength(3));
    expect(document.querySelector("main script")).toBeNull();
  });
});
