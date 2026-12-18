import type { Response } from "supertest";

/** 返事の Set-Cookie の見出しを、Cookie の名前ごとに読む */
export function setCookies(response: Response): Record<string, string> {
  const raw = response.headers["set-cookie"] as unknown;
  const lines = Array.isArray(raw) ? (raw as string[]) : typeof raw === "string" ? [raw] : [];
  return Object.fromEntries(lines.map((line) => [line.split("=")[0], line]));
}

/** Set-Cookie の1行から、値だけを取り出す */
export function cookieValue(line: string | undefined): string {
  return line?.split(";")[0].split("=").slice(1).join("=") ?? "";
}

/** 次の頼みに付ける Cookie の見出し（access_token と refresh_token） */
export function cookieHeader(response: Response): string {
  const cookies = setCookies(response);
  return Object.entries(cookies)
    .map(([name, line]) => `${name}=${cookieValue(line)}`)
    .join("; ");
}
