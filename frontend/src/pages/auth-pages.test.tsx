// ログイン・新規登録・ログアウト・プロフィールの画面(docs/テスト設計/05_画面の部品.md 段階1 UI-01〜12)。
// 画面は本物と同じ道順(router.tsx)で動かし、サーバーの呼び出し(api)だけをまねにする
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError, type Me } from "../api/types";
import { ToastProvider } from "../components/Toast";
import { routes } from "../router";

// 本物の形の呼び出しを土台にする(まだ作っていない機能は NOT_IMPLEMENTED を返し、画面は止まらない)
vi.mock("../api", async () => ({ api: (await import("./../api/real-api")).api }));

// 画面の移り変わりを待つ。テストをたくさん同時に流すと遅くなるので、ふつう(1秒)より長く待つ
configure({ asyncUtilTimeout: 5000 });

const TARO: Me ={ id: "1", displayName: "太郎", bio: null, email: "taro@example.com", isOperator: false };

beforeEach(() => {
  // 本物のサーバーは呼ばない。まねにしていない呼び出しは「つながらない」になる
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** 画面を開く。ログインしているかどうかは me で決める */
function open(path: string, me: Me | null = null, state?: unknown) {
  if (me) vi.spyOn(api.auth, "me").mockResolvedValue(me);
  else vi.spyOn(api.auth, "me").mockRejectedValue(new ApiError(401, "AUTH_REQUIRED", "ログインしてください"));
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname: path, state }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { router, client, user: userEvent.setup() };
}

describe("S-1 ログイン", () => {
  // UI-01
  it("空のままでは送らない", async () => {
    const login = vi.spyOn(api.auth, "login");
    const { user } = open("/login");
    await user.click(await screen.findByRole("button", { name: "ログイン" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("メールアドレスとパスワードを入力してください");
    expect(login).not.toHaveBeenCalled();
  });

  async function fillLogin(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("メールアドレス"), "taro@example.com");
    await user.type(screen.getByLabelText("パスワード"), "abc12345");
    await user.click(screen.getByRole("button", { name: "ログイン" }));
  }

  // UI-02
  it("ログインに失敗したら文言を出し、入れたメールアドレスは残る", async () => {
    vi.spyOn(api.auth, "login").mockRejectedValue(new ApiError(401, "LOGIN_FAILED", "メールアドレスまたはパスワードが違います"));
    const { user } = open("/login");
    await fillLogin(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("メールアドレスまたはパスワードが違います");
    expect(screen.getByLabelText("メールアドレス")).toHaveValue("taro@example.com");
  });

  // UI-03
  it("試しすぎたら文言を出す", async () => {
    vi.spyOn(api.auth, "login").mockRejectedValue(new ApiError(429, "TOO_MANY_REQUESTS", "x"));
    const { user } = open("/login");
    await fillLogin(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("試した回数が多すぎます。しばらくしてからもう一度お試しください");
  });

  // UI-04
  it("ログインしていないときに開こうとした画面に、ログインしたら戻る", async () => {
    vi.spyOn(api.auth, "login").mockResolvedValue(TARO);
    const { user, router } = open("/users/1");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    await fillLogin(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/users/1"));
  });

  it("移ってきたのでなければ、ログインしたら S-3(/)を開く", async () => {
    vi.spyOn(api.auth, "login").mockResolvedValue(TARO);
    const { user, router } = open("/login");
    await fillLogin(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  // UI-05
  it("送っている間は、ボタンを2回押せない", async () => {
    let finish: (me: Me) => void = () => {};
    const login = vi.spyOn(api.auth, "login").mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user } = open("/login");
    await fillLogin(user);
    const button = screen.getByRole("button", { name: "送信中…" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(login).toHaveBeenCalledOnce();
    finish(TARO);
  });
});

describe("S-2 新規登録", () => {
  async function fillSignup(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText(/^招待コード/), "code");
    await user.type(screen.getByLabelText(/^メールアドレス/), "taro@example.com");
    await user.type(screen.getByLabelText(/^表示名/), "太郎");
    await user.type(screen.getByLabelText(/^パスワード必須$/), "abc12345");
    await user.type(screen.getByLabelText(/^パスワード（確認）/), "abc12345");
    await user.click(screen.getByRole("button", { name: "登録する" }));
  }

  // UI-06
  it("招待コードが違えば、招待コードの欄の下に出す", async () => {
    vi.spyOn(api.auth, "signup").mockRejectedValue(
      new ApiError(400, "INVITE_CODE_INVALID", "招待コードが違います", { inviteCode: ["招待コードが違います"] }),
    );
    const { user } = open("/signup");
    await fillSignup(user);
    const field = screen.getByLabelText(/^招待コード/);
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(field).toHaveAccessibleDescription("招待コードが違います");
  });

  // UI-07
  it("メールアドレスが重なれば、メールアドレスの欄の下に出す", async () => {
    vi.spyOn(api.auth, "signup").mockRejectedValue(
      new ApiError(409, "DUPLICATE", "x", { email: ["このメールアドレスはすでに登録されています"] }),
    );
    const { user } = open("/signup");
    await fillSignup(user);
    await waitFor(() =>
      expect(screen.getByLabelText(/^メールアドレス/)).toHaveAccessibleDescription("このメールアドレスはすでに登録されています"),
    );
  });

  // UI-08
  it("サーバーの入力のエラーも、欄ごとに出す", async () => {
    vi.spyOn(api.auth, "signup").mockRejectedValue(
      new ApiError(400, "VALIDATION_FAILED", "x", { displayName: ["表示名は30文字以内で入力してください"] }),
    );
    const { user } = open("/signup");
    await fillSignup(user);
    await waitFor(() =>
      expect(screen.getByLabelText(/^表示名/)).toHaveAccessibleDescription("表示名は30文字以内で入力してください"),
    );
  });

  // UI-09
  it("登録できたら S-3 を開き、見出しに表示名が出る", async () => {
    vi.spyOn(api.auth, "signup").mockResolvedValue(TARO);
    const { user, router } = open("/signup");
    await fillSignup(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("button", { name: /太郎/ })).toBeInTheDocument();
  });
});

describe("見出しのメニューとプロフィール", () => {
  async function logout(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /太郎/ }));
    await user.click(screen.getByRole("menuitem", { name: "ログアウト" }));
  }

  // UI-10
  it("ログアウトすると、ログインの画面に移り、ログインの状態を消す", async () => {
    const logoutApi = vi.spyOn(api.auth, "logout").mockResolvedValue(undefined);
    const { user, router, client } = open("/", TARO);
    await logout(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(logoutApi).toHaveBeenCalledOnce();
    expect(client.getQueryData(["me"])).toBeNull();
  });

  // UI-11
  it("ログアウトに失敗しても、ログインの画面に移る", async () => {
    vi.spyOn(api.auth, "logout").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "x"));
    const { user, router, client } = open("/", TARO);
    await logout(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(client.getQueryData(["me"])).toBeNull();
  });

  // UI-12
  it("プロフィールを直すと、プロフィールと見出しの名前が変わる", async () => {
    const renamed: Me = { ...TARO, displayName: "花子", bio: "よろしく" };
    vi.spyOn(api.auth, "logout");
    const update = vi.spyOn(api.users, "updateProfile").mockResolvedValue(renamed);
    const get = vi.spyOn(api.users, "get").mockResolvedValue({ id: "1", displayName: "花子", bio: "よろしく" });
    const { user, router } = open("/settings/profile", TARO);

    const name = await screen.findByLabelText(/^表示名/);
    await user.clear(name);
    await user.type(name, "花子");
    await user.type(screen.getByLabelText("自己紹介"), "よろしく");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/users/1"));
    expect(update).toHaveBeenCalledWith({ displayName: "花子", bio: "よろしく" });
    expect(await screen.findByRole("heading", { name: "花子" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /花子/ })).toBeInTheDocument();
    expect(get).toHaveBeenCalled();
  });
});
