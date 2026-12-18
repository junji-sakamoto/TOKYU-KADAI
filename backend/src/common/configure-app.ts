import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import type { AuthedRequest } from "../auth/public.decorator.js";
import { type LogWriter, requestLogger } from "./logging/request-logger.js";

/**
 * アプリの共通の設定。本番と同じ形で確かめるため、main.ts とテストの両方で使う。
 * @param logWriter 頼みごとのログを書く先。テストでは、まねの部品を渡す
 */
export function configureApp(app: NestExpressApplication, logWriter?: LogWriter): void {
  // 使っている部品（Express）の名前を、返事の見出しに出さない
  app.disable("x-powered-by");
  // Render の前にある取り次ぎ（プロキシ）を1つだけ信じ、利用者の本当の IP アドレスを使う（回数の制限。機能定義書 01 4.3）
  app.set("trust proxy", 1);
  // ログの行に、ログインのガードが確かめた人の ID を書く（頼みを返し終えたときに読む）
  app.use(requestLogger(logWriter, (request) => (request as AuthedRequest).userId?.toString()));
  // ログインのトークンは Cookie で受け取る（機能定義書 01 4.2）
  app.use(cookieParser());
  // 受け取るのは JSON だけ。アプリは bodyParser: false で作り、ここで上限を決める
  app.useBodyParser("json", { limit: "64kb" });
  app.setGlobalPrefix("api");
}
