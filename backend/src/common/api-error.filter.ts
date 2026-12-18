import { type ArgumentsHost, Catch, type ExceptionFilter, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { ApiError } from "./api-error.js";

/** NestJS や Express が投げたエラーの番号（404、413 など）を取り出す */
function statusOf(error: unknown): number | null {
  if (!(error instanceof Error)) return null;
  const value = "status" in error ? error.status : "statusCode" in error ? error.statusCode : null;
  return typeof value === "number" ? value : null;
}

/** 利用者に見せてよいエラーに直す。直せないもの（思いがけないエラー）は null */
function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  const status = statusOf(error);
  if (status === null || status < 400 || status >= 500) return null;
  switch (status) {
    case 403:
      return new ApiError(403, "FORBIDDEN", "この操作はできません");
    case 404:
      return new ApiError(404, "NOT_FOUND", "見つかりません");
    case 429:
      return new ApiError(
        429,
        "TOO_MANY_REQUESTS",
        "試した回数が多すぎます。しばらくしてからもう一度お試しください",
      );
    default:
      // 読めない JSON（400）、大きすぎる本文（413）など、頼み方の誤り
      return new ApiError(status, "BAD_REQUEST", "送られたデータの形が正しくありません");
  }
}

/** エラー番号（errorId）を、頼みごとのログ（request-logger.ts）にも渡すための置き場所 */
export const ERROR_ID = Symbol("errorId");
export type ResponseWithErrorId = Response & { [ERROR_ID]?: string };

/**
 * すべてのエラーを { error: { code, message } } の形で返す（docs/機能定義書/01_新規登録とログイン.md 7.1）。
 * 内部の詳細（SQL、スタックトレース）は返事に入れず、ログにだけ出す
 */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger("Error");

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<ResponseWithErrorId>();

    let error = toApiError(exception);
    if (!error) {
      error = new ApiError(500, "INTERNAL_ERROR", "エラーが起きました。時間をおいてもう一度お試しください");
      this.logger.error(
        `errorId=${error.errorId} ${request.method} ${request.path}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    if (error.errorId) response[ERROR_ID] = error.errorId;

    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(error.status).json(error.toBody());
  }
}
