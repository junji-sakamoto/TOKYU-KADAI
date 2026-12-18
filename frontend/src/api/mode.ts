// 画面がダミーと本物のどちらを呼ぶか(環境変数 VITE_API_MODE。CR-004)。
// vite.config.ts が、組み立てるときに読む
export type ApiMode = "mock" | "real";

/**
 * VITE_API_MODE を確かめる。書かなければ mock(画面の試作の動かし方を変えない)。
 * 打ち間違い(Real、test など)は、ダミーのまま動かずにエラーで止める
 */
export function parseApiMode(value: string | undefined): ApiMode {
  if (value === undefined || value === "") return "mock";
  if (value === "mock" || value === "real") return value;
  throw new Error(`VITE_API_MODE は mock か real にしてください(今の値：${value})`);
}
