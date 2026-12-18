// Vitestを起動する(RaiseChat から流用。frontend/scripts/test.mjs と同じ考え)。
// Windowsでは、ターミナルによって作業フォルダが「c:\...」と小文字になることがある。
// そのままだとVitestが同じファイルを別物として二重に読み込み、全テストが失敗するため、
// 先に正式な表記(C:\...)へそろえる。
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = realpathSync.native(process.cwd());
process.chdir(root);
await import(
  pathToFileURL(join(root, "node_modules", "vitest", "vitest.mjs")).href
);
