// 画面からは作れない「終わったイベント」を、E2E の使い捨てのデータベースの日時を書き換えて作る
import { execFileSync } from "node:child_process";

/** イベントの開始・終了・締め切りを、days 日だけ前にずらす */
export function moveEventBack(id: string, days: number): void {
  const container = process.env.E2E_DATABASE_CONTAINER;
  if (!container) throw new Error("E2E のデータベースの入れ物が分かりません(global-setup.ts)");
  const shift = `interval '${Number(days)} days'`;
  const sql = `UPDATE events SET starts_at = starts_at - ${shift}, ends_at = ends_at - ${shift}, deadline_at = deadline_at - ${shift} WHERE id = ${BigInt(id)}`;
  const out = execFileSync("docker", ["exec", container, "psql", "-U", "e2e", "-d", "tokytukadai_e2e", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
  if (out.trim() !== "UPDATE 1") throw new Error(`イベントの日時を変えられませんでした：${out}`);
}
