/**
 * provider-budget.ts — free-tier request budgets for upstream AI providers
 *
 * Every provider this app uses (Gemini, OpenRouter, Groq, Cloudflare Workers AI)
 * is on a free plan, and their limits are enforced **per project/organisation**,
 * not per user. When the daily cap runs out, the provider returns 429 and every
 * farmer gets a broken diagnosis — so the app has to spend the free quota in a
 * planned order instead of discovering the wall by hitting it.
 *
 * This module keeps a soft ledger per provider:
 *   - requests per minute (rolling 60 s window)
 *   - requests per day (resets at 00:00 UTC — Gemini resets at midnight Pacific,
 *     Groq and Cloudflare at midnight UTC; UTC is the conservative middle)
 *   - a cooldown after a provider answers 429 with `Retry-After`
 *
 * It is deliberately in-memory: serverless instances each keep their own
 * counters, so this is a safety brake, not exact accounting. Budgets are set
 * below the published caps to absorb that drift (see ai-models.ts). The
 * provider is still the source of truth — a 429 from upstream always wins and
 * is fed back in through `noteBudgetOutcome`.
 */

export interface ProviderBudgetLimits {
  /** Requests allowed per rolling minute. */
  requestsPerMinute: number;
  /** Requests allowed per UTC day. */
  requestsPerDay: number;
}

export type BudgetFailureReason = "rpm" | "rpd" | "cooldown";

export interface BudgetDecision {
  allowed: boolean;
  reason?: BudgetFailureReason;
  /** Requests left in today's budget after this claim. */
  remainingToday: number;
  /** How long until the blocking window clears (0 when allowed). */
  retryAfterMs: number;
}

interface BudgetState {
  day: string;
  dayUsed: number;
  minuteStart: number;
  minuteUsed: number;
  cooldownUntil: number;
  /** Set when a provider told us the *daily* cap is gone. */
  dailyExhausted: boolean;
  calls: number;
  failures: number;
  rateLimited: number;
}

export interface BudgetSnapshot {
  provider: string;
  usedToday: number;
  limitToday: number;
  remainingToday: number;
  usedThisMinute: number;
  limitPerMinute: number;
  cooldownMs: number;
  dailyExhausted: boolean;
  calls: number;
  failures: number;
  rateLimited: number;
}

const MINUTE_MS = 60_000;
const MAX_COOLDOWN_MS = 15 * MINUTE_MS;

const states = new Map<string, BudgetState>();
/** Limits are re-registered on every claim so env overrides take effect live. */
const limits = new Map<string, ProviderBudgetLimits>();

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function freshState(now: number): BudgetState {
  return {
    day: utcDay(now),
    dayUsed: 0,
    minuteStart: now,
    minuteUsed: 0,
    cooldownUntil: 0,
    dailyExhausted: false,
    calls: 0,
    failures: 0,
    rateLimited: 0,
  };
}

function currentState(key: string, now: number): BudgetState {
  const existing = states.get(key);
  let state = existing ?? freshState(now);

  // New UTC day → new daily allowance (a cooldown, however, carries over).
  if (state.day !== utcDay(now)) {
    state = { ...freshState(now), cooldownUntil: state.cooldownUntil };
  }
  // Rolling minute window.
  if (now - state.minuteStart >= MINUTE_MS) {
    state.minuteStart = now;
    state.minuteUsed = 0;
  }
  states.set(key, state);
  return state;
}

/**
 * Reserve one request against a provider's free budget.
 *
 * Call this immediately before the provider request; if it returns
 * `allowed: false`, move to the next tier instead of sending the request.
 */
export function claimBudget(
  key: string,
  quota: ProviderBudgetLimits,
  now: number = Date.now()
): BudgetDecision {
  limits.set(key, quota);
  const state = currentState(key, now);

  if (state.cooldownUntil > now) {
    return {
      allowed: false,
      reason: "cooldown",
      remainingToday: Math.max(0, quota.requestsPerDay - state.dayUsed),
      retryAfterMs: state.cooldownUntil - now,
    };
  }

  if (state.dailyExhausted || state.dayUsed >= quota.requestsPerDay) {
    const dayEnd = Date.parse(`${utcDay(now)}T00:00:00.000Z`) + 24 * 60 * 60 * 1000;
    return {
      allowed: false,
      reason: "rpd",
      remainingToday: 0,
      retryAfterMs: Math.max(0, dayEnd - now),
    };
  }

  if (state.minuteUsed >= quota.requestsPerMinute) {
    return {
      allowed: false,
      reason: "rpm",
      remainingToday: Math.max(0, quota.requestsPerDay - state.dayUsed),
      retryAfterMs: Math.max(0, state.minuteStart + MINUTE_MS - now),
    };
  }

  state.dayUsed += 1;
  state.minuteUsed += 1;
  state.calls += 1;
  states.set(key, state);

  return {
    allowed: true,
    remainingToday: Math.max(0, quota.requestsPerDay - state.dayUsed),
    retryAfterMs: 0,
  };
}

/**
 * Give reserved quota back when the request never reached the provider
 * (missing key, DNS failure, our own abort). Failed attempts still count at
 * OpenRouter, so this is only used for pre-flight failures, not 5xx/429.
 */
export function refundBudget(key: string, now: number = Date.now()): void {
  const state = states.get(key);
  if (!state) return;
  if (state.day !== utcDay(now)) return;
  state.dayUsed = Math.max(0, state.dayUsed - 1);
  state.minuteUsed = Math.max(0, state.minuteUsed - 1);
  state.calls = Math.max(0, state.calls - 1);
  states.set(key, state);
}

export interface BudgetOutcome {
  /** Provider verdict for the request that was just sent. */
  status: "ok" | "rate_limited" | "quota_exhausted" | "error";
  /** Provider `Retry-After` in ms, when it sent one. */
  retryAfterMs?: number;
  now?: number;
}

/**
 * Record what the provider said. A 429 means our ledger is behind reality, so
 * it is corrected here: short retry-afters become a cooldown, and a
 * "daily/quota" flavoured 429 writes off the rest of the day for that provider.
 */
export function noteBudgetOutcome(key: string, outcome: BudgetOutcome): void {
  const now = outcome.now ?? Date.now();
  const state = currentState(key, now);

  if (outcome.status === "ok") {
    states.set(key, state);
    return;
  }

  state.failures += 1;

  if (outcome.status === "rate_limited" || outcome.status === "quota_exhausted") {
    state.rateLimited += 1;

    if (outcome.status === "quota_exhausted") {
      state.dailyExhausted = true;
      const dayEnd = Date.parse(`${utcDay(now)}T00:00:00.000Z`) + 24 * 60 * 60 * 1000;
      state.cooldownUntil = dayEnd;
    } else {
      // Provider said "too many requests" but not "out of daily quota", so back
      // off for its Retry-After (one minute when it sent none), capped so a
      // bogus header can never park a provider for the whole day.
      const requested = outcome.retryAfterMs && outcome.retryAfterMs > 0 ? outcome.retryAfterMs : MINUTE_MS;
      state.cooldownUntil = now + Math.min(requested, MAX_COOLDOWN_MS);
    }
  }

  states.set(key, state);
}

/** Read-only view of every tracked provider, for the dashboard. */
export function getBudgetSnapshot(now: number = Date.now()): BudgetSnapshot[] {
  return Array.from(states.entries())
    .map(([provider, state]) => {
      const quota = limits.get(provider) ?? { requestsPerMinute: 0, requestsPerDay: 0 };
      const isToday = state.day === utcDay(now);
      const usedToday = isToday ? state.dayUsed : 0;
      const usedThisMinute = now - state.minuteStart < MINUTE_MS ? state.minuteUsed : 0;
      return {
        provider,
        usedToday,
        limitToday: quota.requestsPerDay,
        remainingToday: Math.max(0, quota.requestsPerDay - usedToday),
        usedThisMinute,
        limitPerMinute: quota.requestsPerMinute,
        cooldownMs: Math.max(0, state.cooldownUntil - now),
        dailyExhausted: state.dailyExhausted && isToday,
        calls: state.calls,
        failures: state.failures,
        rateLimited: state.rateLimited,
      };
    })
    .sort((a, b) => a.provider.localeCompare(b.provider));
}

/** Test/reset hook — clears every ledger. */
export function resetBudgets(): void {
  states.clear();
  limits.clear();
}

/** Parse a `Retry-After` header (seconds or HTTP date) into milliseconds. */
export function parseRetryAfterMs(value: string | null | undefined, now: number = Date.now()): number {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}
