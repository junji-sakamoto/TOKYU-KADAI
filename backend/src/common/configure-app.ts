import type { NestExpressApplication } from "@nestjs/platform-express";
import { type LogWriter, requestLogger } from "./logging/request-logger.js";

/**
 * アプリの共通の設定。本番と同じ形で確かめるため、main.ts とテストの両方で使う。
 * @param logWriter 頼みごとのログを書く先。テストでは、まねの部品を渡す
 */
export function configureApp(app: NestExpressApplication, logWriter?: LogWriter): void {
  // 使っている部品（Express）の名前を、返事の見出しに出さない
  app.disable("x-powered-by");
  app.use(requestLogger(logWriter));
  // 受け取るのは JSON だけ。アプリは bodyParser: false で作り、ここで上限を決める
  app.useBodyParser("json", { limit: "64kb" });
  app.setGlobalPrefix("api");
}
