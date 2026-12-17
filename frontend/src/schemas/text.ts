// 文字数の数え方(機能一覧 3.2)。全角と半角を区別せず、1文字を1と数える(絵文字も1文字)
const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

export function countChars(value: string): number {
  let n = 0;
  for (const _ of segmenter.segment(value)) n++;
  return n;
}

/** 前後の空白(全角の空白と改行も)を除く */
export function trimAll(value: string): string {
  return value.replace(/^[\s　]+|[\s　]+$/g, "");
}
