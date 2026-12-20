import { ApiError } from "./api-error.js";

/** ID の形（正の整数。BIGINT に収まる 18桁まで） */
const ID_PATTERN = /^[1-9]\d{0,17}$/;

/** URL の中の ID を読む。形が違えば 400（観点表 03 PR-04、EA-16） */
export function parseId(id: string): bigint {
  if (!ID_PATTERN.test(id)) throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
  return BigInt(id);
}
