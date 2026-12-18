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

/**
 * サーバーを呼び、成功なら中身を返す。失敗なら ApiError を投げる。
 * ダミー(src/mock)が投げるものと同じ形にそろえ、画面の側を変えずに済むようにする
 */
export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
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

  const data = await readJson(response);
  if (response.ok) return data as T;

  if (isErrorBody(data)) {
    const { code, message, fields, errorId } = data.error;
    throw new ApiError(response.status, code, message, fields, errorId);
  }
  // エラーの形でない返事(公開先が止まっているときの HTML など)でも、画面は止めない
  throw new ApiError(response.status, "INTERNAL_ERROR", "サーバーでエラーが起きました。時間をおいてもう一度お試しください");
}
