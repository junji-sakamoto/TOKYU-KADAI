import { describe, expect, it } from "vitest";
import { computeAvailability } from "./availability";

const now = new Date("2027-01-10T00:00:00.000Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();

const base = {
  status: "PUBLISHED" as const,
  startsAt: at(120),
  endsAt: at(240),
  deadlineAt: at(60),
  capacity: 10,
  registeredCount: 0,
};

describe("受付の状態", () => {
  it("空きがあれば受付中", () => {
    expect(computeAvailability(base, now)).toBe("OPEN");
  });

  it("残りが定員の2割以下なら残りわずか(境目)", () => {
    expect(computeAvailability({ ...base, registeredCount: 7 }, now)).toBe("OPEN"); // 残り3
    expect(computeAvailability({ ...base, registeredCount: 8 }, now)).toBe("FEW_LEFT"); // 残り2
    expect(computeAvailability({ ...base, registeredCount: 9 }, now)).toBe("FEW_LEFT");
  });

  it("定員が少なくても、残り1席なら残りわずか", () => {
    expect(computeAvailability({ ...base, capacity: 3, registeredCount: 2 }, now)).toBe("FEW_LEFT");
    expect(computeAvailability({ ...base, capacity: 3, registeredCount: 1 }, now)).toBe("OPEN");
  });

  it("定員に達したら満席", () => {
    expect(computeAvailability({ ...base, registeredCount: 10 }, now)).toBe("FULL");
  });

  it("締め切りちょうどから締め切り", () => {
    expect(computeAvailability({ ...base, deadlineAt: at(0) }, now)).toBe("CLOSED");
    expect(computeAvailability({ ...base, deadlineAt: at(1) }, now)).toBe("OPEN");
  });

  it("満席でも、締め切り後は締め切りと出す", () => {
    expect(computeAvailability({ ...base, deadlineAt: at(-1), registeredCount: 10 }, now)).toBe("CLOSED");
  });

  it("開始から終了の前までは開催中、終了ちょうどから終了", () => {
    expect(computeAvailability({ ...base, startsAt: at(0) }, now)).toBe("ONGOING");
    expect(computeAvailability({ ...base, startsAt: at(-60), endsAt: at(0) }, now)).toBe("ENDED");
  });

  it("中止がいちばん強い", () => {
    expect(computeAvailability({ ...base, status: "CANCELED", startsAt: at(-60), endsAt: at(-1) }, now)).toBe("CANCELED");
  });
});
