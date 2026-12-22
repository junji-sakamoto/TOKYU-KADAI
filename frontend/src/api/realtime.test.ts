// リアルタイムの通知の受け取り(docs/テスト設計/04_画面のロジック.md AP-30)。
// socket.io-client をまねにして、受け取り方、つなぎ直したときの読み直し、トークンの出し直しを確かめる
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

/** まねの Socket。on で登録した処理を、テストから呼ぶ */
const fake = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  return {
    handlers,
    socket: {
      active: false,
      on: (name: string, handler: (...args: unknown[]) => void) => handlers.set(name, handler),
      connect: vi.fn(),
      disconnect: vi.fn(),
    },
    io: vi.fn(),
  };
});

vi.mock("socket.io-client", () => ({ io: (...args: unknown[]) => fake.io(...args) }));
const requestMock = vi.hoisted(() => vi.fn());
vi.mock("./http", () => ({ request: requestMock }));

const { subscribeRealtime } = await import("./realtime");

const fire = (name: string, ...args: unknown[]) => (fake.handlers.get(name) as Handler)(...args);

beforeEach(() => {
  fake.handlers.clear();
  fake.socket.active = false;
  fake.socket.connect.mockReset();
  fake.socket.disconnect.mockReset();
  fake.io.mockReset().mockReturnValue(fake.socket);
  requestMock.mockReset().mockResolvedValue({});
});

describe("リアルタイムの通知", () => {
  // AP-30
  it("Cookie を付けて同じ番地につなぎ、notification:new を受け取る", () => {
    const listener = vi.fn();
    subscribeRealtime(listener);
    expect(fake.io).toHaveBeenCalledWith({ withCredentials: true, autoConnect: false });
    expect(fake.socket.connect).toHaveBeenCalledTimes(1);
    const notification = { id: "1", type: "NEW_REGISTRATION" };
    fire("notification:new", { notification, unreadCount: 2 });
    expect(listener).toHaveBeenCalledWith(notification, 2);
  });

  it("つなぎ直したときだけ onReconnect を呼ぶ(最初につないだときは呼ばない)", () => {
    const onReconnect = vi.fn();
    subscribeRealtime(vi.fn(), onReconnect);
    fire("connect");
    expect(onReconnect).not.toHaveBeenCalled();
    fire("connect");
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("トークンの期限切れで断られたら、出し直してからつなぎ直す。上限は2回", async () => {
    subscribeRealtime(vi.fn());
    fake.socket.connect.mockClear();
    for (let i = 0; i < 3; i += 1) fire("connect_error", new Error("TOKEN_EXPIRED"));
    await vi.waitFor(() => expect(fake.socket.connect).toHaveBeenCalledTimes(2));
    expect(requestMock).toHaveBeenCalledWith("GET", "/auth/me");
  });

  it.each([
    ["ログインしていない", "AUTH_REQUIRED", false],
    ["通信の切れ目(Socket.IO が自動でつなぎ直す)", "xhr poll error", true],
  ])("%s ときは、こちらからはつなぎ直さない", async (_label, message, active) => {
    subscribeRealtime(vi.fn());
    fake.socket.connect.mockClear();
    fake.socket.active = active;
    fire("connect_error", new Error(message));
    await Promise.resolve();
    expect(requestMock).not.toHaveBeenCalled();
    expect(fake.socket.connect).not.toHaveBeenCalled();
  });

  it("返した関数で切る。切ったあとは、出し直しが終わってもつながない", async () => {
    let finish: (v: unknown) => void = () => {};
    requestMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const stop = subscribeRealtime(vi.fn());
    fake.socket.connect.mockClear();
    fire("connect_error", new Error("TOKEN_EXPIRED"));
    stop();
    expect(fake.socket.disconnect).toHaveBeenCalled();
    finish({});
    await Promise.resolve();
    expect(fake.socket.connect).not.toHaveBeenCalled();
  });
});
