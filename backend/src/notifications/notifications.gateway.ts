import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { AuthService } from "../auth/auth.service.js";
import { ACCESS_COOKIE } from "../auth/cookies.js";

/** 送るイベントの名前（機能定義書 06 4.1） */
export const NOTIFICATION_EVENT = "notification:new";

/** その人だけの部屋 */
export const userRoom = (userId: bigint) => `user:${String(userId)}`;

/** Cookie の見出しから、1つの値を取り出す */
export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * アプリの中の通知を、リアルタイムで送る（F-50。docs/機能定義書/06_通知.md 4.1）。
 * RaiseChat と同じく、サーバーから送るだけに使う。画面からの書き込みは HTTP の窓口だけで受ける。
 * 接続のときに access_token の Cookie を確かめ、正しくなければ断る（画面はトークンを出し直してから、つなぎ直す）。
 * 接続したあとにトークンの期限が切れても、接続は続ける（つなぎ直すときに確かめる）。
 * 画面と同じ番地からだけつなぐので、別のサイトからの接続の許可（CORS）は出さない。
 * Cookie は SameSite=Strict なので、別のサイトから開かれても送られない
 */
@WebSocketGateway({ serveClient: false })
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  private server!: Server;

  constructor(private readonly auth: AuthService) {}

  afterInit(server: Server): void {
    // つなぐ前に確かめる。断るときの文字は、画面がトークンを出し直すかを決めるのに使う
    server.use((socket, next) => {
      const token = readCookie(socket.handshake.headers.cookie, ACCESS_COOKIE);
      if (!token) {
        next(new Error("AUTH_REQUIRED"));
        return;
      }
      this.auth.verifyAccessToken(token).then(
        (userId) => {
          (socket.data as { userId?: bigint }).userId = userId;
          next();
        },
        () => next(new Error("TOKEN_EXPIRED")),
      );
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const userId = (socket.data as { userId?: bigint }).userId;
    if (userId === undefined) {
      socket.disconnect(true);
      return;
    }
    await socket.join(userRoom(userId));
  }

  /** その人の画面（いくつ開いていても全部）に送る */
  emitTo(userId: bigint, payload: unknown): void {
    // テストなどで、まだ待ち受けていないときは何もしない
    if (!this.server) return;
    this.server.to(userRoom(userId)).emit(NOTIFICATION_EVENT, payload);
  }
}
