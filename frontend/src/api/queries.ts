// TanStack Query の読み込みをまとめる。キーの付け方をそろえ、読み直し(invalidate)をしやすくする
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from ".";
import type { EventQuery } from "./types";

const next = (last: { nextCursor: string | null }) => last.nextCursor;

export function useCategories() {
  // カテゴリは変わらないので、一度読んだら覚えておく(機能定義書 02 4.8)
  return useQuery({ queryKey: ["categories"], queryFn: api.categories, staleTime: Infinity });
}

export function useEventList(query: EventQuery) {
  return useInfiniteQuery({
    queryKey: ["events", "list", query],
    queryFn: ({ pageParam }) => api.events.list(query, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: next,
  });
}

export function useEvent(id: string) {
  return useQuery({ queryKey: ["events", "detail", id], queryFn: () => api.events.get(id) });
}

export function useMyRegistrations(tab: "upcoming" | "past") {
  return useInfiniteQuery({
    queryKey: ["events", "mine", tab],
    queryFn: ({ pageParam }) => api.registrations.mine(tab, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: next,
  });
}
