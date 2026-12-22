// リアルタイムの通知を受け取る(段階6。docs/機能定義書/06_通知.md 4.1)。
// サーバーとは Socket.IO でつなぐ。画面と同じ番地なので、ログインの Cookie がそのまま届く(開発中は Vite が取り次ぐ)。
// 受け取るだけに使い、書き込みは HTTP の窓口で行う
import { io } from "socket.io-client";
import { request } from "./http";
import type { NotificationItem } from "./types";

/** サーバーが送る中身(機能定義書 06 4.1) */
type Payload = { notification: NotificationItem; unreadCount: number };

export type NotificationListener = (n: NotificationItem, unreadCount: number) => void;

/** トークンを出し直してつなぎ直す回数の上限(つながるたびに 0 に戻す)。終わらないくり返しを防ぐ */
const MAX_TOKEN_RETRIES = 2;

/**
 * つないで、通知を受け取る。返した関数を呼ぶと切る(ログアウトして画面の枠が消えたとき)。
 * - 切れたら Socket.IO が自動でつなぎ直す。つなぎ直せたら onReconnect を呼び、切れていたあいだの通知を読み直させる
 * - アクセストークンの期限が切れていて断られたら(TOKEN_EXPIRED)、出し直してからつなぎ直す
 * - ログインしていない(AUTH_REQUIRED)ときは、つなぎ直さない
 */
export function subscribeRealtime(listener: NotificationListener, onReconnect?: () => void): () => void {
  const socket = io({ withCredentials: true, autoConnect: false });
  let connectedBefore = false;
  let tokenRetries = 0;
  let closed = false;

  socket.on("notification:new", (payload: Payload) => listener(payload.notification, payload.unreadCount));
  socket.on("connect", () => {
    tokenRetries = 0;
    if (connectedBefore) onReconnect?.();
    connectedBefore = true;
  });
  socket.on("connect_error", (error: Error) => {
    // 通信の切れ目なら、Socket.IO が自動でつなぎ直す
    if (socket.active || closed) return;
    if (error.message !== "TOKEN_EXPIRED" || tokenRetries >= MAX_TOKEN_RETRIES) return;
    tokenRetries += 1;
    // ふつうの呼び出しと同じ仕組みで出し直す(期限切れなら http.ts が出し直してから呼び直す)
    request("GET", "/auth/me").then(
      () => {
        if (!closed) socket.connect();
      },
      () => {},
    );
  });
  socket.connect();

  return () => {
    closed = true;
    socket.disconnect();
  };
}
