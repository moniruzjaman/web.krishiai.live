/**
 * Hybrid-analysis consensus engine
 *
 * Runs the free-tier vision ladder (src/lib/ai/vision.ts) best → good:
 *   1. Ask the strongest rung that still has free quota.
 *   2. If that answer is confident (structured JSON + confidence_pct), stop there
 *      and spend exactly one request.
 *   3. Otherwise ask a second rung *from a different provider family* and score
 *      agreement (>= 80% merges); a disagreement is settled by a cheap text
 *      tiebreaker.
 *
 * This replaces the old always-parallel Gemini + Qwen-VL pair, which cost two
 * requests per diagnosis even when the first answer was already confident — with
 * free tiers capped around 20–50 requests/day that halved daily capacity.
 *
 * Used by diagnose / soil_analysis / crop_database when offline confidence is low.
 */

import { FREE_BUDGETS, GROQ_MODEL, timeoutSignal } from "./ai-models";
import {
  claimBudget,
  noteBudgetOutcome,
  parseRetryAfterMs,
} from "./ai/provider-budget";
import {
  createVisionSession,
  ensureVisionLadderFresh,
  getVisionLadder,
  hasInlineImage,
  type VisionAttempt,
  type VisionProvider,
  type VisionSuccess,
  type VisionTier,
} from "./ai/vision";

export interface HybridMessage {
  role: string;
  content: unknown;
}

export interface HybridAnalysisInput {
  messages: HybridMessage[];
  imageAttached: boolean;
  systemPrompt: string;
  /** Per-provider budget for each ladder rung (first opinion). */
  timeoutMs?: number;
  /**
   * Budget for the second opinion when the first answer is not confident.
   * Defaults to `timeoutMs`, so callers budget `timeoutMs + secondOpinionTimeoutMs
   * + tiebreakTimeoutMs` inside the route's maxDuration.
   */
  secondOpinionTimeoutMs?: number;
  /** Budget for the Groq tiebreaker (text only, no image). */
  tiebreakTimeoutMs?: number;
}

export interface HybridAnalysisResult {
  text: string;
  provider: string;
  structured: Record<string, unknown> | null;
  agreement: number;
  consensus: boolean;
  sources: string[];
  /** Ladder rungs that answered, in order (ids from ai/vision.ts). */
  tiers: string[];
  /** True when the second opinion came from a different provider family. */
  independent: boolean;
  /** Diagnostic trail: skips and failures, safe to log (no prompts, no keys). */
  trail: string[];
}

interface ProviderResult {
  text: string;
  provider: string;
  structured: Record<string, unknown> | null;
}


const DEFAULT_TIMEOUT_MS = 6_000;
const DEFAULT_TIEBREAK_TIMEOUT_MS = 2_500;
const AGREEMENT_THRESHOLD = 0.8;
/** A single rung answering this confidently does not need a second opinion. */
const CONFIDENT_ENOUGH_PCT = 70;

export function extractStructuredJson(text: string): Record<string, unknown> | null {
  try {
    const marker = "---JSON_SUMMARY---";
    const endMarker = "---END_JSON---";
    const startIdx = text.indexOf(marker);
    const endIdx = text.indexOf(endMarker);
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
      const fence = text.match(/```json\s*([\s\S]*?)```/i);
      if (fence) return JSON.parse(fence[1].trim()) as Record<string, unknown>;
      return null;
    }
    return JSON.parse(text.slice(startIdx + marker.length, endIdx).trim()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeName(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, " ")
    .trim();
}

function tokenSet(value: unknown): Set<string> {
  return new Set(normalizeName(value).split(" ").filter((t) => t.length > 2));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function chemicalOverlap(a: Record<string, unknown> | null, b: Record<string, unknown> | null): number {
  const namesA = new Set(
    ((a?.chemical_options as Array<{ name_bn?: string; trade_name?: string }> | undefined) || [])
      .flatMap((c) => [normalizeName(c.name_bn), normalizeName(c.trade_name)])
      .filter(Boolean),
  );
  const namesB = new Set(
    ((b?.chemical_options as Array<{ name_bn?: string; trade_name?: string }> | undefined) || [])
      .flatMap((c) => [normalizeName(c.name_bn), normalizeName(c.trade_name)])
      .filter(Boolean),
  );
  return jaccard(namesA, namesB);
}

export function scoreAgreement(
  a: Record<string, unknown> | null,
  b: Record<string, unknown> | null,
): number {
  if (!a && !b) return 0;
  if (!a || !b) return 0.55;

  const nameScore = Math.max(
    jaccard(tokenSet(a.disease_name), tokenSet(b.disease_name)),
    jaccard(tokenSet(a.disease_name_bn), tokenSet(b.disease_name_bn)),
  );
  const causeScore = normalizeName(a.cause_type) === normalizeName(b.cause_type) ? 1 : 0;
  const bioticScore = normalizeName(a.biotic_abiotic) === normalizeName(b.biotic_abiotic) ? 1 : 0;
  const chemScore = chemicalOverlap(a, b);

  return Number((nameScore * 0.4 + causeScore * 0.25 + bioticScore * 0.15 + chemScore * 0.2).toFixed(3));
}

function mergeStructured(
  a: Record<string, unknown> | null,
  b: Record<string, unknown> | null,
  agreement: number,
): Record<string, unknown> | null {
  if (!a) return b;
  if (!b) return a;
  const confA = Number(a.confidence_pct) || 0;
  const confB = Number(b.confidence_pct) || 0;
  const primary = confA >= confB ? a : b;
  const secondary = confA >= confB ? b : a;
  const recs = Array.from(
    new Set([
      ...((primary.key_recommendations as string[]) || []),
      ...((secondary.key_recommendations as string[]) || []),
    ]),
  ).slice(0, 6);
  const blended = Math.round((confA + confB) / 2 * (0.85 + agreement * 0.15));
  return {
    ...primary,
    confidence_pct: Math.min(95, blended),
    key_recommendations: recs.length ? recs : primary.key_recommendations,
  };
}

async function callGroqTiebreaker(
  systemPrompt: string,
  gemini: ProviderResult,
  openrouter: ProviderResult,
  timeoutMs: number,
): Promise<ProviderResult | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  // The tiebreaker is a real provider call: it draws on the same free Groq
  // budget as the ladder, so it must be claimed like any other rung.
  const decision = await claimBudget("groq", FREE_BUDGETS.groq);
  if (!decision.allowed) return null;

  const payload = {
    gemini: gemini.structured || { raw: gemini.text.slice(0, 1200) },
    openrouter: openrouter.structured || { raw: openrouter.text.slice(0, 1200) },
  };

  let res: Response;
  try {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: timeoutSignal(timeoutMs),
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.2,
        max_tokens: 1800,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content:
              "Two models disagreed on a crop diagnosis. Pick the more plausible result for Bangladesh field conditions, then output the mandatory dual-language CABI format including JSON_SUMMARY.\n\n" +
              JSON.stringify(payload),
          },
        ],
      }),
    });
  } catch (error) {
    await noteBudgetOutcome("groq", { status: "error" });
    throw error;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error?.message;
    const daily = /per day|daily/i.test(message ?? "");
    await noteBudgetOutcome("groq", {
      status: daily ? "quota_exhausted" : res.status === 429 ? "rate_limited" : "error",
      retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
    });
    throw new Error(message || `Groq HTTP ${res.status}`);
  }

  await noteBudgetOutcome("groq", { status: "ok" });
  const text = data?.choices?.[0]?.message?.content || "";
  if (!text) return null;
  return { text, provider: "Groq tiebreaker", structured: extractStructuredJson(text) };
}

function toProviderResult(result: VisionSuccess): ProviderResult {
  return {
    text: result.text,
    provider: result.provider,
    structured: extractStructuredJson(result.text),
  };
}

function isConfident(structured: Record<string, unknown> | null): boolean {
  if (!structured) return false;
  const name = structured.disease_name || structured.disease_name_bn;
  const pct = Number(structured.confidence_pct);
  return !!name && Number.isFinite(pct) && pct >= CONFIDENT_ENOUGH_PCT;
}

/**
 * Second opinions are most valuable from a *different* provider family: two
 * Gemini tiers agree with each other even when both are wrong. So the follow-up
 * ladder skips the family that already answered.
 */
function ladderWithout(family: VisionProvider): VisionTier[] {
  const full = getVisionLadder();
  const filtered = full.filter((tier) => tier.provider !== family);
  return filtered.length > 0 ? filtered : full;
}

export async function runHybridAnalysis(
  input: HybridAnalysisInput,
  /**
   * Optional sink so the caller can report *why* nothing answered when the
   * result is null (quota spent vs. no keys vs. provider errors).
   */
  sink?: { trail: string[] },
): Promise<HybridAnalysisResult | null> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const secondOpinionTimeoutMs = input.secondOpinionTimeoutMs ?? timeoutMs;
  const tiebreakTimeoutMs = input.tiebreakTimeoutMs ?? DEFAULT_TIEBREAK_TIMEOUT_MS;
  const { messages, systemPrompt } = input;
  const hasImage = input.imageAttached || hasInlineImage(messages);

  // Free model IDs churn (see ai/model-catalog.ts). Refresh in the background so
  // this request uses the ladder we know about, and the next one benefits from
  // whatever the providers currently offer. TTL-guarded: at most once per 6 h.
  void ensureVisionLadderFresh();

  const trail: string[] = sink?.trail ?? [];
  const recordTrail = (attempts: VisionAttempt[]) => {
    for (const attempt of attempts) {
      trail.push(`${attempt.tier}:${attempt.ok ? "ok" : attempt.skipped ?? attempt.failure ?? "failed"}`);
    }
  };

  // ── First opinion: the best rung with free quota left ──────────────────────
  const primarySession = createVisionSession({ messages, systemPrompt, hasImage, timeoutMs });
  const primary = await primarySession.next();
  recordTrail(primarySession.attempts());

  if (!primary) return null;

  const primaryResult = toProviderResult(primary);

  if (isConfident(primaryResult.structured)) {
    return {
      text: primaryResult.text,
      provider: primaryResult.provider,
      structured: primaryResult.structured,
      agreement: 1,
      consensus: false,
      sources: [primary.provider],
      tiers: [primary.tier],
      independent: false,
      trail,
    };
  }

  // ── Second opinion: different provider family first, then the remaining rungs
  const secondarySession = createVisionSession({
    messages,
    systemPrompt,
    hasImage,
    timeoutMs: secondOpinionTimeoutMs,
    ladder: ladderWithout(primary.providerKey),
  });
  let secondary = await secondarySession.next();
  recordTrail(secondarySession.attempts());

  if (!secondary) {
    // No cross-family rung left — fall back to the rest of the primary ladder.
    secondary = await primarySession.next();
    recordTrail(primarySession.attempts().slice(-1));
  }

  if (!secondary) {
    return {
      text: primaryResult.text,
      provider: primaryResult.provider,
      structured: primaryResult.structured,
      agreement: 0.65,
      consensus: false,
      sources: [primary.provider],
      tiers: [primary.tier],
      independent: false,
      trail,
    };
  }

  const secondaryResult = toProviderResult(secondary);
  const independent = secondary.providerKey !== primary.providerKey;
  const agreement = scoreAgreement(primaryResult.structured, secondaryResult.structured);

  if (agreement >= AGREEMENT_THRESHOLD) {
    return {
      text: primaryResult.text,
      provider: `Vision consensus (${primary.provider} + ${secondary.provider})`,
      structured: mergeStructured(primaryResult.structured, secondaryResult.structured, agreement),
      agreement,
      consensus: true,
      sources: [primary.provider, secondary.provider],
      tiers: [primary.tier, secondary.tier],
      independent,
      trail,
    };
  }

  // ── Disagreement: settle it with a cheap text-only tiebreaker ─────────────
  let tie: ProviderResult | null = null;
  try {
    tie = await callGroqTiebreaker(systemPrompt, primaryResult, secondaryResult, tiebreakTimeoutMs);
  } catch {
    tie = null;
  }

  if (tie) {
    trail.push("groq-tiebreak:ok");
    return {
      text: tie.text,
      provider: `Vision + ${tie.provider}`,
      structured: tie.structured || mergeStructured(primaryResult.structured, secondaryResult.structured, agreement),
      agreement,
      consensus: false,
      sources: [primary.provider, secondary.provider, tie.provider],
      tiers: [primary.tier, secondary.tier],
      independent,
      trail,
    };
  }

  const fallback =
    (Number(primaryResult.structured?.confidence_pct) || 0) >=
    (Number(secondaryResult.structured?.confidence_pct) || 0)
      ? primaryResult
      : secondaryResult;

  return {
    text: fallback.text,
    provider: `${fallback.provider} (no consensus)`,
    structured: fallback.structured,
    agreement,
    consensus: false,
    sources: [primary.provider, secondary.provider],
    tiers: [primary.tier, secondary.tier],
    independent,
    trail,
  };
}
