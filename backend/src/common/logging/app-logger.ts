import { ConsoleLogger } from "@nestjs/common";

/**
 * サーバーのログの書き手（docs/非機能要件.md 4章。jyokyu-kadai と同じ）。
 * - 本番（NODE_ENV=production。Render）：1行に1つの JSON。Render のログの画面で、項目ごとに探せる
 * - 手元：色の付いた、人が読みやすい形
 * 出す先は、どちらも画面（標準出力）だけ。ファイルには書かない
 */
export function createAppLogger(nodeEnv: string | undefined): ConsoleLogger {
  return new ConsoleLogger({ json: nodeEnv === "production" });
}
