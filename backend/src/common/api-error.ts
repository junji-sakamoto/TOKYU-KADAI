import { randomUUID } from "node:crypto";

/** エラーの code（docs/機能定義書/01_新規登録とログイン.md 7.1）。段階ごとに足す */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "BAD_REQUEST"
  | "INVITE_CODE_INVALID"
  | "LOGIN_FAILED"
  | "AUTH_REQUIRED"
  | "TOKEN_EXPIRED"
  | "ORIGIN_NOT_ALLOWED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "EVENT_NOT_OPEN"
  | "HAS_REGISTRATIONS"
  | "CAPACITY_TOO_SMALL"
  | "OWN_EVENT"
  | "DEADLINE_PASSED"
  | "ALREADY_REGISTERED"
  | "EVENT_FULL"
  | "NOT_REGISTERED"
  | "QUESTION_ALREADY_ANSWERED"
  | "NO_RECIPIENTS"
  | "INQUIRY_CLOSED"
  | "FEEDBACK_NOT_OPEN"
  | "FEEDBACK_ALREADY_SENT"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE";

/** 返事のエラーの形 { error: { code, message, fields?, errorId? } } */
export type ApiErrorBody = {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string[]>;
    errorId?: string;
  };
};

/**
 * 利用者に見せてよいエラー。投げると、決まった形の返事になる（api-error.filter.ts）。
 * 500 と 503 には、ログと照らし合わせるためのエラー番号（errorId）を付ける
 */
export class ApiError extends Error {
  readonly errorId?: string;

  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
    if (status >= 500) this.errorId = randomUUID();
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
        ...(this.errorId ? { errorId: this.errorId } : {}),
      },
    };
  }
}
