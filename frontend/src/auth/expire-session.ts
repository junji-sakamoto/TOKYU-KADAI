import type { QueryClient } from "@tanstack/react-query";
import { ME_KEY } from "./use-me";

/**
 * ログインの出し直しに失敗したら(ログインが切れたら)、覚えていた中身を消す。ログインの画面に移る(機能定義書 01 4.2)

 *
 * 「ログインしている人」は消さず、null に書き換える。画面を開いた直後は、それを読んでいる途中でここに来るので、
 * 全部消す(clear)と、画面は消えた読み込みを待ち続け、「読み込み中…」のまま止まる
 */
export function expireSession(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
  queryClient.getMutationCache().clear();
  queryClient.setQueryData(ME_KEY, null);
}
