import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { ApiError, type Me } from "../api/types";

export const ME_KEY = ["me"] as const;

/**
 * ログインしている人(F-07)。ログインしていなければ null。
 * 決めるのはサーバー。画面は、ボタンの出し方を変えるためだけに使う
 */
export function useMe() {
  return useQuery<Me | null>({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await api.auth.me();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        // 本物の形で、ログインをまだ作っていない間(段階0)は、ログインしていないのと同じに扱う。
        // 画面全体を止めずに S-1 を出し、ログインのボタンで「この機能はまだ作っていません」と知らせる(CR-004)
        if (e instanceof ApiError && e.code === "NOT_IMPLEMENTED") return null;
        throw e;
      }
    },
    staleTime: Infinity,
  });
}
