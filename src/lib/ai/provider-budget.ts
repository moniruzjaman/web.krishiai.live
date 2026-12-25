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
 * Persistence: by default the ledger is in-memory (per serverless instance).
 * When `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set, the ledger is shared
 * across instances through the `ai_budget_ledger` table so concurrent warm
 * instances cannot each spend a full allowance. A failed write never throws — it
 * falls back to in-memory for that call.
 *
 * It is deliberately best-effort: the provider is still the source of truth — a
 * 429 from upstream always wins and is fed back in through `noteBudgetOutcome`.
 */

import { getTursoClient, hasTurso } from "../turso";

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

export interface BudgetState {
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

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function freshState(now: number): BudgetState {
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

/** Align a loaded state to the current day/minute buckets (pure). */
export function prepareState(state: BudgetState, now: number): BudgetState {
  let s = state;
  // New UTC day → new daily allowance (a cooldown, however, carries over).
  if (s.day !== utcDay(now)) {
    s = { ...freshState(now), cooldownUntil: s.cooldownUntil };
  }
  // Rolling minute window.
  if (now - s.minuteStart >= MINUTE_MS) {
    s = { ...s, minuteStart: now, minuteUsed: 0 };
  }
  return s;
}

/**
 * Reserve one request against a provider's free budget (pure decision).
 * Mutates `state` in place when granted; returns the decision without persisting.
 *
 * Call this immediately before the provider request; if it returns
 * `allowed: false`, move to the next tier instead of sending the request.
 */
export function decideClaim(
  state: BudgetState,
  quota: ProviderBudgetLimits,
  now: number
): BudgetDecision {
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

  return {
    allowed: true,
    remainingToday: Math.max(0, quota.requestsPerDay - state.dayUsed),
    retryAfterMs: 0,
  };
}

/**
 * Record what the provider said (pure decision). Mutates `state` in place.
 *
 * A 429 means our ledger is behind reality, so it is corrected here: short
 * retry-afters become a cooldown, and a "daily/quota" flavoured 429 writes off
 * the rest of the day for that provider.
 */
export function recordOutcome(
  state: BudgetState,
  outcome: { status: "ok" | "rate_limited" | "quota_exhausted" | "error"; retryAfterMs?: number; now?: number },
  now: number
): void {
  if (outcome.status === "ok") return;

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
}

function snapshotOf(
  provider: string,
  state: BudgetState,
  quota: ProviderBudgetLimits,
  now: number
): BudgetSnapshot {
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
}

// ── Persistence: in-memory (default, single instance) ────────────────────

const states = new Map<string, BudgetState>();
/** Limits are re-registered on every claim so env overrides take effect live. */
const limits = new Map<string, ProviderBudgetLimits>();

function currentState(key: string, now: number): BudgetState {
  let state = states.get(key) ?? freshState(now);
  state = prepareState(state, now);
  states.set(key, state);
  return state;
}

// ── Persistence: shared via Turso (multi-instance) ───────────────────────

let _budgetSchemaReady = false;
let _budgetSchemaPromise: Promise<void> | null = null;

async function ensureBudgetSchema(): Promise<void> {
  if (_budgetSchemaReady) return;
  if (!_budgetSchemaPromise) _budgetSchemaPromise = initBudgetSchema();
  await _budgetSchemaPromise;
  _budgetSchemaReady = true;
}

async function initBudgetSchema(): Promise<void> {
  const db = getTursoClient();
  if (!db) return;
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS ai_budget_ledger (
        key TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        day_used INTEGER DEFAULT 0,
        minute_start INTEGER DEFAULT 0,
        minute_used INTEGER DEFAULT 0,
        cooldown_until INTEGER DEFAULT 0,
        daily_exhausted INTEGER DEFAULT 0,
        calls INTEGER DEFAULT 0,
        failures INTEGER DEFAULT 0,
        rate_limited INTEGER DEFAULT 0,
        updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )
    `);
  } catch (err: any) {
    console.error('Turso ai_budget_ledger schema error:', err?.message || err);
  }
}

function rowToState(row: Record<string, unknown>): BudgetState {
  return {
    day: String(row.day ?? ""),
    dayUsed: Number(row.day_used ?? 0),
    minuteStart: Number(row.minute_start ?? 0),
    minuteUsed: Number(row.minute_used ?? 0),
    cooldownUntil: Number(row.cooldown_until ?? 0),
    dailyExhausted: Boolean(row.daily_exhausted),
    calls: Number(row.calls ?? 0),
    failures: Number(row.failures ?? 0),
    rateLimited: Number(row.rate_limited ?? 0),
  };
}

function stateToRowArgs(key: string, state: BudgetState, now: number): Array<string | number | boolean | null> {
  return [
    key,
    state.day,
    state.dayUsed,
    state.minuteStart,
    state.minuteUsed,
    state.cooldownUntil,
    state.dailyExhausted ? 1 : 0,
    state.calls,
    state.failures,
    state.rateLimited,
    new Date(now).toISOString(),
  ];
}

async function loadSharedState(key: string, now: number): Promise<BudgetState> {
  const db = getTursoClient();
  if (!db) return freshState(now);
  await ensureBudgetSchema();
  const res = await db.execute({ sql: "SELECT * FROM ai_budget_ledger WHERE key = ?", args: [key] });
  if (res.rows.length === 0) return freshState(now);
  return prepareState(rowToState(res.rows[0] as Record<string, unknown>), now);
}

async function saveSharedState(key: string, state: BudgetState, now: number): Promise<void> {
  const db = getTursoClient();
  if (!db) return;
  try {
    await db.execute({
      sql: `INSERT INTO ai_budget_ledger (key, day, day_used, minute_start, minute_used, cooldown_until, daily_exhausted, calls, failures, rate_limited, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              day = excluded.day,
              day_used = excluded.day_used,
              minute_start = excluded.minute_start,
              minute_used = excluded.minute_used,
              cooldown_until = excluded.cooldown_until,
              daily_exhausted = excluded.daily_exhausted,
              calls = excluded.calls,
              failures = excluded.failures,
              rate_limited = excluded.rate_limited,
              updated_at = excluded.updated_at`,
      args: stateToRowArgs(key, state, now),
    });
  } catch (err: any) {
    console.error("Turso ai_budget_ledger save error:", err?.message || err);
  }
}

// ── Public API (async; uses shared Turso ledger when configured) ─────────

/**
 * Reserve one request against a provider's free budget.
 * Resolves to the in-memory decision when Turso is not configured.
 */
export async function claimBudget(
  key: string,
  quota: ProviderBudgetLimits,
  now: number = Date.now()
): Promise<BudgetDecision> {
  limits.set(key, quota);
  if (hasTurso()) {
    const state = await loadSharedState(key, now);
    const decision = decideClaim(state, quota, now);
    await saveSharedState(key, state, now);
    return decision;
  }
  const state = currentState(key, now);
  const decision = decideClaim(state, quota, now);
  states.set(key, state);
  return decision;
}

/**
 * Give reserved quota back when the request never reached the provider
 * (missing key, DNS failure, our own abort). Failed attempts still count at
 * OpenRouter, so this is only used for pre-flight failures, not 5xx/429.
 */
export async function refundBudget(key: string, now: number = Date.now()): Promise<void> {
  if (hasTurso()) {
    const db = getTursoClient();
    if (!db) return;
    await ensureBudgetSchema();
    const res = await db.execute({ sql: "SELECT * FROM ai_budget_ledger WHERE key = ?", args: [key] });
    if (res.rows.length === 0) return;
    const state = prepareState(rowToState(res.rows[0] as Record<string, unknown>), now);
    if (state.day !== utcDay(now)) return;
    state.dayUsed = Math.max(0, state.dayUsed - 1);
    state.minuteUsed = Math.max(0, state.minuteUsed - 1);
    state.calls = Math.max(0, state.calls - 1);
    await saveSharedState(key, state, now);
    return;
  }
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
export async function noteBudgetOutcome(key: string, outcome: BudgetOutcome): Promise<void> {
  const now = outcome.now ?? Date.now();

  if (hasTurso()) {
    const db = getTursoClient();
    if (!db) return;
    await ensureBudgetSchema();
    const res = await db.execute({ sql: "SELECT * FROM ai_budget_ledger WHERE key = ?", args: [key] });
    if (res.rows.length === 0) return;
    const state = prepareState(rowToState(res.rows[0] as Record<string, unknown>), now);
    recordOutcome(state, outcome, now);
    await saveSharedState(key, state, now);
    return;
  }

  const state = currentState(key, now);
  recordOutcome(state, outcome, now);
  states.set(key, state);
}

/** Read-only view of every tracked provider, for the dashboard. */
export async function getBudgetSnapshot(now: number = Date.now()): Promise<BudgetSnapshot[]> {
  if (hasTurso()) {
    const db = getTursoClient();
    if (!db) return [];
    await ensureBudgetSchema();
    const res = await db.execute({
      sql: "SELECT key, day, day_used, minute_start, minute_used, cooldown_until, daily_exhausted, calls, failures, rate_limited FROM ai_budget_ledger",
    });
    const out: BudgetSnapshot[] = [];
    for (const row of res.rows) {
      const provider = String(row.key);
      const quota = limits.get(provider) ?? { requestsPerMinute: 0, requestsPerDay: 0 };
      const state = prepareState(rowToState(row as Record<string, unknown>), now);
      out.push(snapshotOf(provider, state, quota, now));
    }
    return out.sort((a, b) => a.provider.localeCompare(b.provider));
  }

  return Array.from(states.entries())
    .map(([provider, state]) => {
      const quota = limits.get(provider) ?? { requestsPerMinute: 0, requestsPerDay: 0 };
      return snapshotOf(provider, prepareState(state, now), quota, now);
    })
    .sort((a, b) => a.provider.localeCompare(b.provider));
}

/** Test/reset hook — clears every ledger. */
export async function resetBudgets(): Promise<void> {
  states.clear();
  limits.clear();
  if (hasTurso()) {
    const db = getTursoClient();
    if (!db) return;
    try {
      await db.execute({ sql: "DELETE FROM ai_budget_ledger" });
    } catch {
      /* ignore — best effort */
    }
  }
}

/** Parse a `Retry-After` header (seconds or HTTP date) into milliseconds. */
export function parseRetryAfterMs(value: string | null | undefined, now: number = Date.now()): number {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}
