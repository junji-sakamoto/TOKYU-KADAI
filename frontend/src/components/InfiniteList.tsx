import { type InfiniteData, type UseInfiniteQueryResult } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef } from "react";
import type { Page } from "../api/types";
import { QueryPending } from "./QueryPending";

/**
 * 20件ずつ出し、下までスクロールすると続きを読む一覧(機能一覧 3.6、画面設計 4章)。
 * 同じ ID が2回届いたら1つにまとめる(申込の多い順で、順番が入れ替わったとき)
 */
export function InfiniteList<T extends { id: string }>({
  query,
  render,
  empty,
  endText,
}: {
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>>;
  render: (item: T) => ReactNode;
  empty: ReactNode;
  endText?: string;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending || (query.isError && !query.data)) return <QueryPending query={query} />;

  const seen = new Set<string>();
  const items = query.data.pages.flatMap((p) => p.items).filter((x) => !seen.has(x.id) && seen.add(x.id));
  if (items.length === 0) return <>{empty}</>;

  return (
    <>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id}>{render(item)}</li>
        ))}
      </ul>
      <div ref={sentinel} className="py-6 text-center text-sm text-slate-500">
        {isFetchingNextPage ? (
          "読み込み中…"
        ) : query.isFetchNextPageError ? (
          <>
            <p role="alert">読み込めませんでした</p>
            <button type="button" onClick={() => void fetchNextPage()} className="btn-secondary mt-2">
              再読み込み
            </button>
          </>
        ) : hasNextPage ? (
          <button type="button" onClick={() => void fetchNextPage()} className="btn-secondary">
            続きを読み込む
          </button>
        ) : (
          (endText ?? "これ以上のイベントはありません")
        )}
      </div>
    </>
  );
}
