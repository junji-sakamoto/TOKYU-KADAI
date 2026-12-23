const pad = (n: number) => String(n).padStart(2, "0");

/** 全角の数字・スラッシュ・ハイフンを半角にする(日本語入力のまま打ったとき) */
function toHalfWidth(text: string): string {
  return text
    .replace(/[０-９／－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[ー―‐]/g, "-");
}

/** 区切りあり "2027/1/15"・"2027-01-15"、8けた "20270115"、6けた "202731"(年・月1けた・日1けた) */
const PATTERNS = [
  /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/,
  /^(\d{4})(\d{2})(\d{2})$/,
  /^(\d{4})(\d)(\d)$/,
];

/**
 * 手で入れた日付を "2027-01-15" にする。ない日・読めない形なら null(CR-007、CR-009)。
 * 7けた("2027111")は、1月11日とも11月1日とも読めるので受け付けない
 */
export function parseDateText(text: string): string | null {
  const s = toHalfWidth(text.trim());
  const hit = PATTERNS.map((p) => p.exec(s)).find((h) => h !== null);
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]) - 1, Number(hit[3])];
  if (m < 0 || m > 11 || d < 1 || d > new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) return null;
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
