// Vitestを起動する(RaiseChat から流用)。
// Windowsでは、ターミナルによって作業フォルダが「c:\...」と小文字になることがある。
// そのままだとVitestが同じファイルを別物として二重に読み込み、全テストが失敗するため、
// 先に正式な表記(C:\...)へそろえる。
// 「--env TZ=…」を付けると、パソコンの時間帯を変えて流す(日本以外でも日本時間で出すことを確かめる)
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const envIndex = process.argv.indexOf("--env");
if (envIndex !== -1) {
  const [key, value] = process.argv[envIndex + 1].split("=");
  process.env[key] = value;
  process.argv.splice(envIndex, 2);
}

const root = realpathSync.native(process.cwd());
process.chdir(root);
await import(
  pathToFileURL(join(root, "node_modules", "vitest", "vitest.mjs")).href
);
