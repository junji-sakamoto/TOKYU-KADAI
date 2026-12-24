// 続きの読み込み(画面設計 4章「続きの読み込み」。docs/テスト設計/05_画面の部品.md UI-50)
import { QueryClient, QueryClientProvider, useInfiniteQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../api/types";
import { InfiniteList } from "./InfiniteList";

type Item = { id: string };
type Load = (cursor: string | null) => Promise<Page<Item>>;

function List({ load }: { load: Load }) {
  const query = useInfiniteQuery({
    queryKey: ["items"],
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  return <InfiniteList query={query} render={(item) => <p>イベント{item.id}</p>} empty="なし" />;
}

beforeEach(() => {
  // jsdom には、見えている所まで来たかを調べる機能がない。続きはボタンで読む
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});

describe("InfiniteList", () => {
  // UI-50
  it("続きが読めなければ文言と「再読み込み」を出し、押すと続きが出る。前の分は残る", async () => {
    const load = vi.fn<Load>()
      .mockResolvedValueOnce({ items: [{ id: "1" }], nextCursor: "a" })
      .mockRejectedValueOnce(new Error("失敗"))
      .mockResolvedValueOnce({ items: [{ id: "2" }], nextCursor: null });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <List load={load} />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "続きを読み込む" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("読み込めませんでした");
    expect(screen.getByText("イベント1")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(await screen.findByText("イベント2")).toBeInTheDocument();
    expect(screen.getByText("イベント1")).toBeInTheDocument();
    expect(screen.getByText("これ以上のイベントはありません")).toBeInTheDocument();
    expect(load.mock.calls.map(([cursor]) => cursor)).toEqual([null, "a", "a"]);
  });
});
