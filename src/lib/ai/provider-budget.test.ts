import { beforeEach, describe, expect, it } from "vitest";
import {
  claimBudget,
  getBudgetSnapshot,
  noteBudgetOutcome,
  parseRetryAfterMs,
  refundBudget,
  resetBudgets,
} from "./provider-budget";

const LIMITS = { requestsPerMinute: 2, requestsPerDay: 3 };
const T0 = Date.parse("2026-12-24T10:00:00.000Z");

describe("claimBudget", () => {
  beforeEach(async () => {
    await resetBudgets();
  });

  it("hands out the daily allowance and then refuses", async () => {
    const daily = { requestsPerMinute: 10, requestsPerDay: 3 };
    expect((await claimBudget("p", daily, T0)).allowed).toBe(true);
    expect((await claimBudget("p", daily, T0 + 1_000)).allowed).toBe(true);
    expect((await claimBudget("p", daily, T0 + 2_000)).allowed).toBe(true);
    const denied = await claimBudget("p", daily, T0 + 3_000);
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toBe("rpd");
    expect(denied.remainingToday).toBe(0);
  });

  it("enforces the per-minute window, then releases it", async () => {
    await claimBudget("p", LIMITS, T0);
    await claimBudget("p", LIMITS, T0 + 1_000);
    const blocked = await claimBudget("p", LIMITS, T0 + 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("rpm");
    // A minute later the minute bucket is empty again, but the day is not.
    expect((await claimBudget("p", LIMITS, T0 + 61_000)).allowed).toBe(true);
  });

  it("resets the daily allowance on a new UTC day", async () => {
    await claimBudget("p", LIMITS, T0);
    await claimBudget("p", LIMITS, T0 + 1_000);
    await claimBudget("p", LIMITS, T0 + 2_000);
    expect((await claimBudget("p", LIMITS, T0 + 3_000)).allowed).toBe(false);
    expect((await claimBudget("p", LIMITS, T0 + 24 * 60 * 60 * 1000)).allowed).toBe(true);
  });

  it("tracks each provider separately", async () => {
    expect((await claimBudget("a", LIMITS, T0)).allowed).toBe(true);
    expect((await claimBudget("b", LIMITS, T0)).allowed).toBe(true);
    expect((await getBudgetSnapshot(T0)).map((s) => s.provider)).toEqual(["a", "b"]);
  });
});

describe("noteBudgetOutcome", () => {
  beforeEach(async () => {
    await resetBudgets();
  });

  it("parks a provider for the rest of the day after a daily-cap 429", async () => {
    await claimBudget("p", LIMITS, T0);
    await noteBudgetOutcome("p", { status: "quota_exhausted", now: T0 });

    const decision = await claimBudget("p", LIMITS, T0 + 60_000);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("cooldown");
    expect(decision.retryAfterMs).toBeGreaterThan(60_000);
  });

  it("honours Retry-After for a per-minute 429, capped at 15 minutes", async () => {
    await claimBudget("p", LIMITS, T0);
    await noteBudgetOutcome("p", { status: "rate_limited", retryAfterMs: 5_000, now: T0 });
    expect(await claimBudget("p", LIMITS, T0 + 1_000)).toMatchObject({ allowed: false, reason: "cooldown" });
    expect((await claimBudget("p", LIMITS, T0 + 6_000)).allowed).toBe(true);

    await noteBudgetOutcome("p", {
      status: "rate_limited",
      retryAfterMs: 60 * 60 * 1000,
      now: T0 + 7_000,
    });
    const snapshot = (await getBudgetSnapshot(T0 + 8_000)).find((s) => s.provider === "p");
    expect(snapshot?.cooldownMs).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  it("does not block a provider on a plain error", async () => {
    await claimBudget("p", LIMITS, T0);
    await noteBudgetOutcome("p", { status: "error", now: T0 });
    expect((await claimBudget("p", LIMITS, T0 + 1_000)).allowed).toBe(true);
  });
});

describe("refundBudget", () => {
  beforeEach(async () => {
    await resetBudgets();
  });

  it("gives quota back when the request never reached the provider", async () => {
    expect((await claimBudget("p", LIMITS, T0)).remainingToday).toBe(2);
    await refundBudget("p", T0);
    expect((await claimBudget("p", LIMITS, T0)).remainingToday).toBe(2);
  });
});

describe("parseRetryAfterMs", () => {
  it("understands seconds and HTTP dates", () => {
    expect(parseRetryAfterMs("30")).toBe(30_000);
    expect(parseRetryAfterMs(null)).toBe(0);
    expect(parseRetryAfterMs("not-a-number")).toBe(0);
    expect(parseRetryAfterMs(new Date(T0 + 5_000).toUTCString(), T0)).toBe(5_000);
  });
});
