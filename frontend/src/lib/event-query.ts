// 探す条件と URL の行き来(機能定義書 03)。画面の条件の正は URL
import type { EventFormat, EventQuery, EventSort } from "../api/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** URL の ?q=… から条件を読む。形がおかしい値は捨てる(捨てたかどうかも返す) */
export function parseEventQuery(params: URLSearchParams): { query: EventQuery; dropped: boolean } {
  const query: EventQuery = {};
  let dropped = false;
  const q = params.get("q")?.trim();
  if (q) query.q = q.slice(0, 100);
  const category = params.get("category");
  if (category) query.category = category;
  const tags = params.getAll("tag").filter(Boolean);
  if (tags.length) query.tag = tags.slice(0, 5);
  for (const key of ["from", "to"] as const) {
    const v = params.get(key);
    if (v && DATE.test(v)) query[key] = v;
    else if (v) dropped = true;
  }
  // 日付が実在しない(2027-02-30)ときと、範囲が逆のときも捨てる(サーバーは 400 で断る。機能定義書 03 4.2)
  for (const key of ["from", "to"] as const) {
    if (query[key] && !isRealDate(query[key])) {
      delete query[key];
      dropped = true;
    }
  }
  if (query.from && query.to && query.from > query.to) {
    delete query.from;
    delete query.to;
    dropped = true;
  }
  const format = params.get("format");
  if (format === "VENUE" || format === "ONLINE") query.format = format as EventFormat;
  else if (format) dropped = true;
  if (params.get("available") === "1") query.available = true;
  const sort = params.get("sort");
  if (sort === "new" || sort === "popular") query.sort = sort as EventSort;
  else if (sort && sort !== "start") dropped = true;
  if (params.get("past") === "1") query.past = true;
  return { query, dropped };
}

/** "2027-02-30" のような、ない日付でないか */
function isRealDate(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === value;
}

/** 条件を URL の ?q=… にする。初めの値(開始の早い順など)は書かない */
export function toSearchParams(query: EventQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  if (query.category) p.set("category", query.category);
  for (const t of query.tag ?? []) p.append("tag", t);
  if (query.from) p.set("from", query.from);
  if (query.to) p.set("to", query.to);
  if (query.format) p.set("format", query.format);
  if (query.available) p.set("available", "1");
  if (query.sort && query.sort !== "start") p.set("sort", query.sort);
  if (query.past) p.set("past", "1");
  return p;
}

/** 絞り込みの条件の数(スマートフォンの「絞り込み（2）」) */
export function filterCount(q: EventQuery): number {
  return (q.category ? 1 : 0) + (q.tag?.length ?? 0) + (q.from || q.to ? 1 : 0) + (q.format ? 1 : 0) + (q.available ? 1 : 0);
}
