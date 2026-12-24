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
  beforeEach(resetBudgets);

  it("hands out the daily allowance and then refuses", () => {
    const daily = { requestsPerMinute: 10, requestsPerDay: 3 };
    expect(claimBudget("p", daily, T0).allowed).toBe(true);
    expect(claimBudget("p", daily, T0 + 1_000).allowed).toBe(true);
    expect(claimBudget("p", daily, T0 + 2_000).allowed).toBe(true);
    const denied = claimBudget("p", daily, T0 + 3_000);
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toBe("rpd");
    expect(denied.remainingToday).toBe(0);
  });

  it("enforces the per-minute window, then releases it", () => {
    claimBudget("p", LIMITS, T0);
    claimBudget("p", LIMITS, T0 + 1_000);
    const blocked = claimBudget("p", LIMITS, T0 + 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("rpm");
    // A minute later the minute bucket is empty again, but the day is not.
    expect(claimBudget("p", LIMITS, T0 + 61_000).allowed).toBe(true);
  });

  it("resets the daily allowance on a new UTC day", () => {
    claimBudget("p", LIMITS, T0);
    claimBudget("p", LIMITS, T0 + 1_000);
    claimBudget("p", LIMITS, T0 + 2_000);
    expect(claimBudget("p", LIMITS, T0 + 3_000).allowed).toBe(false);
    expect(claimBudget("p", LIMITS, T0 + 24 * 60 * 60 * 1000).allowed).toBe(true);
  });

  it("tracks each provider separately", () => {
    expect(claimBudget("a", LIMITS, T0).allowed).toBe(true);
    expect(claimBudget("b", LIMITS, T0).allowed).toBe(true);
    expect(getBudgetSnapshot(T0).map((s) => s.provider)).toEqual(["a", "b"]);
  });
});

describe("noteBudgetOutcome", () => {
  beforeEach(resetBudgets);

  it("parks a provider for the rest of the day after a daily-cap 429", () => {
    claimBudget("p", LIMITS, T0);
    noteBudgetOutcome("p", { status: "quota_exhausted", now: T0 });

    const decision = claimBudget("p", LIMITS, T0 + 60_000);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("cooldown");
    expect(decision.retryAfterMs).toBeGreaterThan(60_000);
  });

  it("honours Retry-After for a per-minute 429, capped at 15 minutes", () => {
    claimBudget("p", LIMITS, T0);
    noteBudgetOutcome("p", { status: "rate_limited", retryAfterMs: 5_000, now: T0 });
    expect(claimBudget("p", LIMITS, T0 + 1_000)).toMatchObject({ allowed: false, reason: "cooldown" });
    expect(claimBudget("p", LIMITS, T0 + 6_000).allowed).toBe(true);

    noteBudgetOutcome("p", {
      status: "rate_limited",
      retryAfterMs: 60 * 60 * 1000,
      now: T0 + 7_000,
    });
    const snapshot = getBudgetSnapshot(T0 + 8_000).find((s) => s.provider === "p");
    expect(snapshot?.cooldownMs).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  it("does not block a provider on a plain error", () => {
    claimBudget("p", LIMITS, T0);
    noteBudgetOutcome("p", { status: "error", now: T0 });
    expect(claimBudget("p", LIMITS, T0 + 1_000).allowed).toBe(true);
  });
});

describe("refundBudget", () => {
  beforeEach(resetBudgets);

  it("gives quota back when the request never reached the provider", () => {
    expect(claimBudget("p", LIMITS, T0).remainingToday).toBe(2);
    refundBudget("p", T0);
    expect(claimBudget("p", LIMITS, T0).remainingToday).toBe(2);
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
