// サーバーのログの形（docs/テスト設計/03_窓口.md LG-02、docs/非機能要件.md 4章）
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppLogger } from "./app-logger.js";

/** ログの書き手が画面（標準出力）に書いた中身を集める */
function captureStdout(): { output: () => string } {
  const chunks: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    chunks.push(String(chunk));
    return true;
  });
  return { output: () => chunks.join("") };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createAppLogger", () => {
  // LG-02
  it("本番では、1行が1つの JSON として読める", () => {
    const stdout = captureStdout();
    createAppLogger("production").log("GET /api/events 200 12ms user=-", "HTTP");
    const lines = stdout.output().trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      level: "log",
      context: "HTTP",
      message: "GET /api/events 200 12ms user=-",
    });
  });

  it.each(["development", "test", undefined])("本番以外（%s）では、人が読みやすい形（JSON ではない）", (nodeEnv) => {
    const stdout = captureStdout();
    createAppLogger(nodeEnv).log("こんにちは", "HTTP");
    const output = stdout.output();
    expect(output).toContain("こんにちは");
    expect(() => JSON.parse(output.trim())).toThrow(SyntaxError);
  });
});
