// 文字数の数え方（docs/機能一覧.md 3.2）。画面の frontend/src/schemas/text.ts と同じ
const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

/** 全角と半角を区別せず、見た目の1文字を1と数える（絵文字も1文字） */
export function countChars(value: string): number {
  let n = 0;
  for (const _ of segmenter.segment(value)) n++;
  return n;
}

/**
 * データベースの VARCHAR(n) に入るか。VARCHAR はコードポイント（文字の番号）の数で数えるので、
 * 見た目では1文字でも、いくつかの番号を組み合わせた絵文字（家族の絵文字など）は、数文字分になる
 */
export function fitsColumn(value: string, max: number): boolean {
  return countChars(value) <= max && [...value].length <= max;
}

/**
 * 前後の空白（全角の空白と改行も）を除く。String.prototype.trim は全角の空白（U+3000）も除く。
 * 正規表現で書くと、空白をたくさん並べた入力で時間がかかることがある（CodeQL の js/polynomial-redos）
 */
export function trimAll(value: string): string {
  return value.trim();
}
