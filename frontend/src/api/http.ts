// 本物のサーバーを呼ぶ共通の部分(docs/テスト設計/04_画面のロジック.md AP-01〜09)。
// サーバーは画面と同じ番地にあるので、URL は /api/… だけを書く(開発中は Vite が取り次ぐ)
import { ApiError, type ErrorCode } from "./types";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** サーバーのエラーの形(機能定義書 01 7章) */
type ErrorBody = {
  error: { code: ErrorCode; message: string; fields?: Record<string, string[]>; errorId?: string };
};

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

/** 中身を JSON として読む。読めなければ undefined(HTML や空の返事) */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** ログインの窓口そのもの。ここが 401 でも、出し直しはしない(終わらないくり返しを防ぐ。RF-06) */
const AUTH_PATHS = new Set(["/auth/refresh", "/auth/login", "/auth/register", "/auth/logout"]);

/** いま進んでいる出し直し。同時にいくつも期限切れになっても、出し直しは1回だけにし、みんなでこれを待つ(RF-02) */
let refreshing: Promise<void> | null = null;

/** 出し直しに失敗した(ログインが切れた)ときに呼ぶ。main.tsx が、ログインの状態を消す処理を渡す(RF-03) */
let onSessionExpired: () => void = () => {};

export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

/** アクセストークンを出し直す。失敗したら、ログインが切れたことを知らせて、エラーを投げる */
function refreshSession(): Promise<void> {
  refreshing ??= send<void>("POST", "/auth/refresh")
    .catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired();
        throw new ApiError(401, "TOKEN_EXPIRED", "ログインの期限が切れました。もう一度ログインしてください");
      }
      throw error;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * サーバーを呼び、成功なら中身を返す。失敗なら ApiError を投げる。
 * ダミー(src/mock)が投げるものと同じ形にそろえ、画面の側を変えずに済むようにする。
 * アクセストークンが切れていたら(401 TOKEN_EXPIRED)、1回だけ出し直して、同じ頼みを送り直す(機能定義書 01 4.2)
 */
export function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  return withRefresh(path, () => send<T>(method, path, body, readJson as (response: Response) => Promise<T>));
}

/**
 * ファイル(CSV など)を、中身を変えずに受け取る(機能定義書 05 4.3)。
 * 文字(response.text())で読むと、ブラウザが先頭の BOM を取り除き、Excel で文字化けするため、Blob のまま返す。
 * 期限切れの出し直しと、エラーの読み方(JSON)は request と同じ
 */
export function requestBlob(path: string): Promise<Blob> {
  return withRefresh(path, () => send("GET", path, undefined, (response) => response.blob()));
}

/** 期限切れ(401 TOKEN_EXPIRED)なら、1回だけ出し直して送り直す */
async function withRefresh<T>(path: string, attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "TOKEN_EXPIRED" || AUTH_PATHS.has(path)) throw error;
  }
  await refreshSession();
  // 送り直しても切れていたら、そこで止める(出し直しはくり返さない。RF-04)
  return attempt();
}

/** 1回だけ送る。成功のときの中身の読み方は readOk で決める(ふだんは JSON) */
async function send<T>(
  method: Method,
  path: string,
  body?: unknown,
  readOk: (response: Response) => Promise<T> = readJson as (response: Response) => Promise<T>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      // ログインの Cookie を送る(同じサーバーにだけ)
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // サーバーが止まっている、ネットにつながっていないなど
    throw new ApiError(0, "NETWORK_ERROR", "サーバーにつながりませんでした。時間をおいてもう一度お試しください");
  }

  if (response.status === 204) return undefined as T;
  if (response.ok) return readOk(response);

  const data = await readJson(response);
  if (isErrorBody(data)) {
    const { code, message, fields, errorId } = data.error;
    throw new ApiError(response.status, code, message, fields, errorId);
  }
  // エラーの形でない返事(公開先が止まっているときの HTML など)でも、画面は止めない
  throw new ApiError(response.status, "INTERNAL_ERROR", "サーバーでエラーが起きました。時間をおいてもう一度お試しください");
}
