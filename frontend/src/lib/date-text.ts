const pad = (n: number) => String(n).padStart(2, "0");

/** 手で入れた "2027/1/15"・"2027-01-15" を "2027-01-15" にする。ない日なら null */
export function parseDateText(text: string): string | null {
  const hit = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text.trim());
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]) - 1, Number(hit[3])];
  if (m < 0 || m > 11 || d < 1 || d > new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) return null;
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
