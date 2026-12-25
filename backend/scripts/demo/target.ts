// デモのデータの入れ先を決める(docs/データ設計.md 5章)。
// デモのデータは、入れる前に表を空にする。ふだんのデータや公開先のデータを消さないよう、
// パソコンの中の、名前が _demo で終わるデータベースにだけ入れる

export const DEMO_DATABASE = "tokytukadai_demo";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** ふだんの接続先から、同じ PostgreSQL の中の、デモ用のデータベースの接続先を作る */
export function demoDatabaseUrl(databaseUrl: string | undefined): string {
  if (!databaseUrl) throw new Error("DATABASE_URL がありません。リポジトリの一番上の .env を確かめてください(.env.example)");
  const url = new URL(databaseUrl);
  // 相手先を書き換える指定(?host= など)が付いていても効かないよう、後ろの指定は全部外す
  url.search = "";
  url.pathname = `/${DEMO_DATABASE}`;
  assertDemoDatabase(url.href);
  return url.href;
}

/** デモのデータを入れてよいデータベースでなければ、止める。接続先の文字(パスワードを含む)は、エラーに出さない */
export function assertDemoDatabase(databaseUrl: string): void {
  const url = new URL(databaseUrl);
  if (!LOCAL_HOSTS.includes(url.hostname) || url.searchParams.has("host")) {
    throw new Error("デモのデータは、パソコンの中のデータベースにだけ入れられます");
  }
  if (!url.pathname.endsWith("_demo")) {
    throw new Error("デモのデータは、名前が _demo で終わるデータベースにだけ入れられます");
  }
}

/** デモの利用者のパスワード。新規登録と同じ決まり(8〜72文字、半角、英字と数字を含む) */
export function demoPassword(value: string | undefined): string {
  if (!value || !/^[\x21-\x7e]{8,72}$/.test(value) || !/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    throw new Error(".env の DEMO_PASSWORD に、英字と数字を含む、半角8〜72文字のパスワードを書いてください");
  }
  return value;
}
