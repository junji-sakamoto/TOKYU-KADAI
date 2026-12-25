import type { Server } from "node:http";
import request from "supertest";
import { expect } from "vitest";
import { cookieHeader } from "./cookies.js";
import { TEST_INVITE_CODE, TEST_ORIGIN } from "./test-app.js";

export type Account = { cookie: string; id: string };

/** 窓口を、登録した人として呼ぶ道具 */
export function clientOf(server: () => Server) {
  return {
    async signup(name: string): Promise<Account> {
      const response = await request(server())
        .post("/api/auth/register")
        .set("Origin", TEST_ORIGIN)
        .send({ inviteCode: TEST_INVITE_CODE, email: `${name}@example.com`, displayName: name, password: "abc12345" });
      expect(response.status).toBe(201);
      return { cookie: cookieHeader(response), id: response.body.id as string };
    },
    get: (who: Account, path: string) => request(server()).get(path).set("Cookie", who.cookie),
    send: (who: Account, method: "post" | "put" | "patch" | "delete", path: string, body?: object) =>
      request(server())[method](path).set("Origin", TEST_ORIGIN).set("Cookie", who.cookie).send(body),
  };
}
