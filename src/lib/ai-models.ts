/**
 * ai-models.ts — Single source of truth for AI provider model IDs, timeouts and
 * free-tier budgets
 *
 * Every provider call site used to hardcode its own model string. That meant a
 * provider deprecation required edits in four files, and the README's model
 * table could drift away from what the code actually calls.
 *
 * Override any value with an environment variable — no code change needed.
 *
 * ⚠️ Free tiers move fast: providers rotate or retire free models with little
 * notice (Groq retired the Llama 3.x/4 line through 2026, OpenRouter's free
 * vision list changed three times between September and December 2026). If a
 * tier starts failing, check the provider console and override the env var
 * rather than editing code — and lower the matching budget in FREE_BUDGETS if
 * the new model has different caps.
 */

function envOr(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : fallback;
}

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Google Gemini — primary provider (text, vision, PDF/doc analysis). */
export const GEMINI_MODEL = envOr("GEMINI_MODEL", "gemini-3.5-flash");

/**
 * Gemini tier used first for crop-disease vision: the strongest multimodal
 * model on the free plan, but the free allowance is tiny (~20 requests/day),
 * so it is spent sparingly (see VISION_LADDER in ai/vision.ts).
 */
export const GEMINI_VISION_MODEL = envOr("GEMINI_VISION_MODEL", GEMINI_MODEL);

/** Gemini bulk tier — same vision capability, ~25x the free daily quota. */
export const GEMINI_VISION_BULK_MODEL = envOr("GEMINI_VISION_BULK_MODEL", "gemini-3.5-flash-lite");

/** OpenRouter — free-tier text model (chat fallback). */
export const OPENROUTER_CHAT_MODEL = envOr(
  "OPENROUTER_CHAT_MODEL",
  "nvidia/nemotron-3-ultra-550b-a55b:free"
);

/**
 * OpenRouter free vision models, best first. All of them share one free-tier
 * pool (requests per minute/day), which is why the ladder treats OpenRouter as
 * a single budget and these as interchangeable attempts inside it.
 */
export const OPENROUTER_FREE_VISION_MODELS = envOr(
  "OPENROUTER_FREE_VISION_MODELS",
  "nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free"
)
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);

/** OpenRouter — kept for callers that only want "the" free vision model. */
export const OPENROUTER_VISION_MODEL =
  envOr("OPENROUTER_VISION_MODEL", OPENROUTER_FREE_VISION_MODELS[0] ?? "nvidia/nemotron-3.5-super-vl:free");

/** OpenRouter — free text model used by the hybrid consensus engine. */
export const OPENROUTER_TEXT_MODEL = envOr(
  "OPENROUTER_TEXT_MODEL",
  "nvidia/nemotron-3-ultra-550b-a55b:free"
);

/**
 * Groq — fast text tier / tiebreaker. Text-only: Groq's free catalogue has no
 * vision models, and the Llama 3.x/4 IDs this app used to call were retired.
 */
export const GROQ_MODEL = envOr("GROQ_MODEL", "openai/gpt-oss-20b");

/**
 * Groq — free vision tier. Groq's free catalogue has exactly one multimodal
 * model (Qwen3.8-27B, preview); it shares the same 10 RPM / 100 RPD org budget
 * as the text models.
 */
export const GROQ_VISION_MODEL = envOr("GROQ_VISION_MODEL", "qwen/qwen3.8-27b");

/**
 * OVHcloud AI Endpoints — free, EU-hosted, and usable **without an API key**
 * (anonymous: 2 requests/min per IP per model, no daily cap published). Big
 * vision models (Qwen3.5-397B-A17B, Qwen2.5-VL-72B, Mistral-Small-3.2) that
 * would otherwise be out of reach on a free plan.
 */
export const OVH_BASE_URL = envOr("OVH_BASE_URL", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1");
export const OVH_VISION_MODEL = envOr("OVH_VISION_MODEL", "qwen-3-5-397b");
export const OVH_VISION_FALLBACK_MODEL = envOr("OVH_VISION_FALLBACK_MODEL", "qwen-2-5-vl-72b-instruct");

/**
 * Z.ai (Zhipu) — GLM-4.6V-Flash is priced Free on the international platform and
 * accepts images/video. Rate limits for free models are unpublished, so the
 * local budget is deliberately small.
 */
export const ZAI_BASE_URL = envOr("ZAI_BASE_URL", "https://api.z.ai/api/paas/v4");
export const ZAI_VISION_MODEL = envOr("ZAI_VISION_MODEL", "glm-4.6v-flash");

/** Cloudflare Workers AI — last-resort vision tier (free: 10k neurons/day). */
export const CLOUDFLARE_VISION_MODEL = envOr(
  "CLOUDFLARE_VISION_MODEL",
  "@cf/meta/llama-3.2-11b-vision-instruct"
);

/**
 * Default per-provider request budget. Every outbound provider call must be
 * cancellable: an un-timed-out fetch used to consume the whole serverless
 * function budget and skip the offline fallback entirely.
 */
export const AI_REQUEST_TIMEOUT_MS = envNumber("AI_REQUEST_TIMEOUT_MS", 8_000);

/**
 * Free-tier budgets, deliberately set *below* each provider's published caps.
 *
 * Provider limits are per project/organisation, and our ledger is per serverless
 * instance (see ai/provider-budget.ts), so several warm instances can each
 * believe they have quota left. Keeping the local budget a little under the
 * published number absorbs that overshoot; the providers' own 429s are still
 * fed back into the ledger and always win.
 *
 * Published caps (checked December 2026):
 *   Gemini Flash       5 RPM /  20 RPD    Gemini Flash-Lite  15 RPM / 500 RPD
 *   OpenRouter :free  20 RPM /  50 RPD¹   Groq free          10 RPM / 100 RPD
 *   Cloudflare AI     —           10k neurons/day (≈55 vision calls)
 *   OVHcloud anon      2 RPM / IP / model, no published daily cap
 *   Z.ai GLM-4.6V-Flash  unpublished (1 concurrent reported)
 *   ¹ 1,000 RPD once the account has bought $10 of credits — raise
 *     OPENROUTER_FREE_RPD (and OPENROUTER_FREE_RPM) if that applies.
 *
 * `global` is our own ceiling, not a provider's: it bounds the total number of
 * provider calls per UTC day across every feature, so no bug, retry storm or
 * traffic spike can multiply spend. Even in the worst case (billing accidentally
 * enabled on every account) the daily cost stays in single-digit dollars —
 * see docs/FREE-TIER-RISK.md.
 */
export const FREE_BUDGETS = {
  gemini: {
    requestsPerMinute: envNumber("GEMINI_FREE_RPM", 4),
    requestsPerDay: envNumber("GEMINI_FREE_RPD", 16),
  },
  geminiBulk: {
    requestsPerMinute: envNumber("GEMINI_BULK_FREE_RPM", 12),
    requestsPerDay: envNumber("GEMINI_BULK_FREE_RPD", 450),
  },
  openrouter: {
    requestsPerMinute: envNumber("OPENROUTER_FREE_RPM", 15),
    requestsPerDay: envNumber("OPENROUTER_FREE_RPD", 40),
  },
  groq: {
    requestsPerMinute: envNumber("GROQ_FREE_RPM", 8),
    requestsPerDay: envNumber("GROQ_FREE_RPD", 80),
  },
  cloudflare: {
    requestsPerMinute: envNumber("CLOUDFLARE_VISION_RPM", 6),
    requestsPerDay: envNumber("CLOUDFLARE_VISION_RPD", 55),
  },
  ovh: {
    // Anonymous access is 2 RPM per IP per model — this is the strictest free
    // limit in the ladder, so it stays at the published number, not below it.
    requestsPerMinute: envNumber("OVH_FREE_RPM", 2),
    requestsPerDay: envNumber("OVH_FREE_RPD", 120),
  },
  zai: {
    requestsPerMinute: envNumber("ZAI_FREE_RPM", 3),
    requestsPerDay: envNumber("ZAI_FREE_RPD", 60),
  },
  global: {
    requestsPerMinute: envNumber("AI_GLOBAL_FREE_RPM", 60),
    requestsPerDay: envNumber("AI_GLOBAL_FREE_RPD", 800),
  },
} as const;

export type FreeBudgetKey =
  | "gemini"
  | "gemini-bulk"
  | "openrouter"
  | "groq"
  | "cloudflare"
  | "ovh"
  | "zai"
  | "global";

const BUDGET_BY_KEY: Record<FreeBudgetKey, { requestsPerMinute: number; requestsPerDay: number }> = {
  gemini: FREE_BUDGETS.gemini,
  "gemini-bulk": FREE_BUDGETS.geminiBulk,
  openrouter: FREE_BUDGETS.openrouter,
  groq: FREE_BUDGETS.groq,
  cloudflare: FREE_BUDGETS.cloudflare,
  ovh: FREE_BUDGETS.ovh,
  zai: FREE_BUDGETS.zai,
  global: FREE_BUDGETS.global,
};

/** Look up a provider's free budget by ledger key (see ai/provider-budget.ts). */
export function freeBudgetFor(key: FreeBudgetKey) {
  return BUDGET_BY_KEY[key];
}

/** Shared abortable signal helper — keeps provider calls from outliving the route. */
export function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}
