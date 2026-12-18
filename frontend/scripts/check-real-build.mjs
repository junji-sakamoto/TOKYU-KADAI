// 本物の形(VITE_API_MODE=real)で組み立てた画面に、ダミーのデータが入っていないことを確かめる
// (docs/テスト設計/04_画面のロジック.md AP-15、CR-004)。
// 使い方：npm run check:real-build(組み立ててから、出力の中を探す)
// 「node scripts/check-real-build.mjs フォルダ」で、組み立て済みのフォルダだけを確かめることもできる
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// ダミーのデータにしかない文字(デモのアカウント、招待コード、パスワード、見本のイベント)。
// 操作盤の部品(DemoPanel)は画面の部品なので出力に残るが、本物の形では出さない(api.demo が null)
const MOCK_MARKERS = ["yamada@example.com", "DEMO-2027", "demo1234", "山田太郎"];

const outDir = process.argv[2] ?? "dist-real-check";

if (!process.argv[2]) {
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", outDir, "--emptyOutDir"], {
    stdio: "inherit",
    env: { ...process.env, VITE_API_MODE: "real" },
  });
}

/** フォルダの中のファイルを、下の階層まで全部並べる */
function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const found = [];
for (const file of listFiles(outDir)) {
  const text = readFileSync(file, "utf8");
  for (const marker of MOCK_MARKERS) {
    if (text.includes(marker)) found.push(`${file}：「${marker}」`);
  }
}

if (found.length > 0) {
  console.error(`本物の形の出力に、ダミーのデータが入っています。\n${found.join("\n")}`);
  process.exit(1);
}
console.log(`本物の形の出力（${outDir}）に、ダミーのデータは入っていません`);
