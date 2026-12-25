/**
 * vision.ts — free-tier vision ladder for crop-disease diagnosis
 *
 * The analyzer has to answer a photo question with a fixed budget of free
 * provider quota. Getting that right is not about one "best model": it is about
 * spending the scarce strong tiers first and still having somewhere to go when
 * they run dry.
 *
 * The ladder below is ordered best → good. Every rung is free, each with its own
 * documented request budget (docs/VISION-LADDER.md). A session walks the ladder
 * once, skipping rungs that are:
 *   - not configured (no API key),
 *   - text-only (when an image has to be read),
 *   - out of free quota for the minute/day, or cooling down after a 429.
 *
 * Because the rungs are consumed in order, the strongest models are used until
 * their (small) free allowance is gone, then traffic falls through to the bulk
 * tiers that can absorb hundreds of requests a day.
 *
 * Design notes:
 *   - Same inputs/outputs as the rest of the AI layer: text in, text out. JSON
 *     parsing stays in hybrid-analysis so the CABI output format is unchanged.
 *   - Sessions are stateful on purpose: `next()` is what lets the caller run a
 *     second-opinion only when the first opinion was not confident, instead of
 *     always paying for two calls (that behaviour halved daily capacity).
 */

import {
  AI_REQUEST_TIMEOUT_MS,
  CLOUDFLARE_VISION_MODEL,
  FREE_BUDGETS,
  GEMINI_VISION_BULK_MODEL,
  GEMINI_VISION_MODEL,
  GROQ_MODEL,
  GROQ_VISION_MODEL,
  OPENROUTER_FREE_VISION_MODELS,
  OVH_BASE_URL,
  OVH_VISION_FALLBACK_MODEL,
  OVH_VISION_MODEL,
  ZAI_BASE_URL,
  ZAI_VISION_MODEL,
  timeoutSignal,
} from "../ai-models";
import { guardModel } from "./free-only";
import { refreshModelCatalog } from "./model-catalog";
import { generateGeminiContent, type GeminiPart } from "./gemini";
import {
  claimBudget,
  noteBudgetOutcome,
  parseRetryAfterMs,
  refundBudget,
  type ProviderBudgetLimits,
} from "./provider-budget";

// ── Message shapes (structurally compatible with hybrid-analysis) ────────────

export interface VisionBlock {
  type?: string;
  text?: string;
  source?: { type?: string; media_type?: string; data?: string };
}

export interface VisionMessage {
  role: string;
  content: unknown;
}

export interface VisionRequest {
  messages: VisionMessage[];
  systemPrompt: string;
  /** True when the messages carry an inline base64 image. */
  hasImage: boolean;
  /** Per-provider request budget; defaults to the shared AI timeout. */
  timeoutMs?: number;
  /** Replace the ladder (tests, or a caller with its own provider set). */
  ladder?: VisionTier[];
}

// ── Errors ──────────────────────────────────────────────────────────────────

export type VisionFailureKind = "no_key" | "rate_limited" | "quota_exhausted" | "error";

export class VisionProviderError extends Error {
  readonly kind: VisionFailureKind;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    kind: VisionFailureKind,
    message: string,
    options: { status?: number; retryAfterMs?: number } = {}
  ) {
    super(message);
    this.name = "VisionProviderError";
    this.kind = kind;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }
}

// ── Ladder definition ───────────────────────────────────────────────────────

export type VisionProvider = "gemini" | "openrouter" | "groq" | "cloudflare" | "ovh" | "zai";

export interface VisionTier {
  /** Stable id — appears in logs, the dashboard and the API response. */
  id: string;
  /** Human-facing label shown in the provider badge. */
  label: string;
  /** 1 = best available on a free plan; used for ordering and telemetry. */
  quality: number;
  provider: VisionProvider;
  model: string;
  /** Ledger key — several rungs may share one provider budget. */
  budgetKey: string;
  budget: ProviderBudgetLimits;
  /** Groq's free catalogue has no vision models. */
  supportsImage: boolean;
  /** Env vars that must exist before this rung is worth trying. */
  requires: string[];
  call: (request: VisionCallInput) => Promise<VisionCallOutput>;
}

export interface VisionCallInput {
  messages: VisionMessage[];
  systemPrompt: string;
  timeoutMs: number;
}

export interface VisionCallOutput {
  text: string;
  tokensUsed: number;
}

function textFrom(messages: VisionMessage[]): string {
  return messages
    .map((m) => {
      if (typeof m.content === "string") return m.content;
      if (Array.isArray(m.content)) {
        return (m.content as VisionBlock[])
          .filter((b) => b?.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n");
      }
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

function imagesFrom(messages: VisionMessage[]): Array<{ mimeType: string; data: string }> {
  const images: Array<{ mimeType: string; data: string }> = [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content as VisionBlock[]) {
      if (block?.type === "image" && block.source?.type === "base64" && block.source.data) {
        images.push({
          mimeType: block.source.media_type || "image/jpeg",
          data: block.source.data,
        });
      }
    }
  }
  return images;
}

/** True when the conversation carries an inline base64 image. */
export function hasInlineImage(messages: VisionMessage[]): boolean {
  return imagesFrom(messages).length > 0;
}

function toGeminiParts(request: VisionCallInput): GeminiPart[] {
  const parts: GeminiPart[] = [];
  const text = textFrom(request.messages);
  if (text) parts.push({ text });
  for (const image of imagesFrom(request.messages)) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  }
  // A vision model with no image part still needs *something* to answer to.
  if (parts.length === 0) parts.push({ text: request.systemPrompt });
  return parts;
}

function toOpenAIMessages(request: VisionCallInput) {
  const images = imagesFrom(request.messages);
  const text = textFrom(request.messages) || request.systemPrompt;

  const userContent =
    images.length === 0
      ? text
      : [
          { type: "text", text },
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mimeType};base64,${image.data}` },
          })),
        ];

  return [
    { role: "system", content: request.systemPrompt },
    { role: "user", content: userContent },
  ];
}

/** Gemini 429s name the exhausted quota; "PerDay" means today's allowance is gone. */
function geminiFailure(message: string | undefined, status?: number): VisionFailureKind {
  const detail = (message ?? "").toLowerCase();
  if (detail.includes("perday") || detail.includes("per day") || detail.includes("daily")) {
    return "quota_exhausted";
  }
  if (status === 429) return "rate_limited";
  if (status === 403) return "quota_exhausted";
  return "error";
}

/** OpenRouter returns 429 with "free-models-per-day" once the :free pool is spent. */
function openRouterFailure(message: string | undefined, status?: number): VisionFailureKind {
  const detail = (message ?? "").toLowerCase();
  if (status === 402) return "quota_exhausted";
  if (detail.includes("per-day") || detail.includes("per day") || detail.includes("daily")) {
    return "quota_exhausted";
  }
  if (status === 429) return "rate_limited";
  return "error";
}

async function callGeminiTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const outcome = await generateGeminiContent({
    contents: [{ role: "user", parts: toGeminiParts(request) }],
    systemInstruction: request.systemPrompt,
    temperature: 0.3,
    maxTokens: 2500,
    timeoutMs: request.timeoutMs,
    model,
  });

  if (outcome.ok) return { text: outcome.text, tokensUsed: outcome.tokensUsed };
  if (outcome.reason === "no_key") {
    throw new VisionProviderError("no_key", "GEMINI_API_KEY is not set");
  }
  if (outcome.reason === "http") {
    throw new VisionProviderError(geminiFailure(outcome.message, outcome.status), outcome.message ?? "Gemini HTTP error", {
      status: outcome.status,
    });
  }
  throw new VisionProviderError("error", outcome.message ?? `Gemini ${outcome.reason}`);
}

async function callOpenRouterTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new VisionProviderError("no_key", "OPENROUTER_API_KEY is not set");

  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://krishiai.live",
        "X-Title": "KrishiAI Vision Ladder",
      },
      signal: timeoutSignal(request.timeoutMs),
      body: JSON.stringify({
        model,
        max_tokens: 2500,
        temperature: 0.3,
        messages: toOpenAIMessages(request),
      }),
    });
  } catch (error) {
    throw new VisionProviderError("error", error instanceof Error ? error.message : String(error));
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || (data as { error?: unknown })?.error) {
    const message = (data as { error?: { message?: string } })?.error?.message;
    throw new VisionProviderError(openRouterFailure(message, res.status), message ?? `OpenRouter HTTP ${res.status}`, {
      status: res.status,
      retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
    });
  }

  const text = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message
    ?.content;
  if (!text) throw new VisionProviderError("error", "OpenRouter returned an empty completion");

  return {
    text,
    tokensUsed: (data as { usage?: { total_tokens?: number } })?.usage?.total_tokens ?? 0,
  };
}

async function callGroqTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new VisionProviderError("no_key", "GROQ_API_KEY is not set");

  let res: Response;
  try {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: timeoutSignal(request.timeoutMs),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 2500,
        messages: toOpenAIMessages(request),
      }),
    });
  } catch (error) {
    throw new VisionProviderError("error", error instanceof Error ? error.message : String(error));
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message;
    const detail = (message ?? "").toLowerCase();
    const kind: VisionFailureKind =
      detail.includes("per day") || detail.includes("daily")
        ? "quota_exhausted"
        : res.status === 429
          ? "rate_limited"
          : "error";
    throw new VisionProviderError(kind, message ?? `Groq HTTP ${res.status}`, {
      status: res.status,
      retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
    });
  }

  const text = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message
    ?.content;
  if (!text) throw new VisionProviderError("error", "Groq returned an empty completion");

  return {
    text,
    tokensUsed: (data as { usage?: { total_tokens?: number } })?.usage?.total_tokens ?? 0,
  };
}

async function callCloudflareTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const accountId = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  if (!accountId || !token) {
    throw new VisionProviderError("no_key", "CF_ACCOUNT_ID / CF_API_TOKEN are not set");
  }

  let res: Response;
  try {
    res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        signal: timeoutSignal(request.timeoutMs),
        body: JSON.stringify({ messages: toOpenAIMessages(request), max_tokens: 2500 }),
      }
    );
  } catch (error) {
    throw new VisionProviderError("error", error instanceof Error ? error.message : String(error));
  }

  const data = (await res.json().catch(() => null)) as
    | { success?: boolean; result?: { response?: string }; errors?: Array<{ message?: string }> }
    | null;

  if (!res.ok || data?.success === false) {
    const message = data?.errors?.[0]?.message ?? `Cloudflare Workers AI HTTP ${res.status}`;
    const kind: VisionFailureKind =
      /neuron|quota|daily|limit/i.test(message)
        ? "quota_exhausted"
        : res.status === 429
          ? "rate_limited"
          : "error";
    throw new VisionProviderError(kind, message, { status: res.status });
  }

  const text = data?.result?.response;
  if (!text) throw new VisionProviderError("error", "Cloudflare Workers AI returned an empty completion");

  return { text, tokensUsed: 0 };
}

/**
 * OVHcloud AI Endpoints — OpenAI-compatible, and free *without an API key*
 * (anonymous: 2 requests/minute per IP per model). The optional key only raises
 * the rate limit, so the key is used when present and skipped when not.
 */
async function callOvhTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const apiKey = process.env.OVH_AI_ENDPOINTS_API_KEY;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let res: Response;
  try {
    res = await fetch(`${OVH_BASE_URL}/chat/completions`, {
      method: "POST",
      headers,
      signal: timeoutSignal(request.timeoutMs),
      body: JSON.stringify({
        model,
        max_tokens: 2500,
        temperature: 0.3,
        messages: toOpenAIMessages(request),
      }),
    });
  } catch (error) {
    throw new VisionProviderError("error", error instanceof Error ? error.message : String(error));
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message;
    throw new VisionProviderError(
      res.status === 429 ? "rate_limited" : res.status === 402 ? "quota_exhausted" : "error",
      message ?? `OVHcloud HTTP ${res.status}`,
      { status: res.status, retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")) }
    );
  }

  const text = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message
    ?.content;
  if (!text) throw new VisionProviderError("error", "OVHcloud returned an empty completion");

  return {
    text,
    tokensUsed: (data as { usage?: { total_tokens?: number } })?.usage?.total_tokens ?? 0,
  };
}

/** Z.ai (Zhipu) — GLM-4.6V-Flash is priced free on the international platform. */
async function callZaiTier(model: string, request: VisionCallInput): Promise<VisionCallOutput> {
  const apiKey = process.env.ZAI_API_KEY;
  if (!apiKey) throw new VisionProviderError("no_key", "ZAI_API_KEY is not set");

  let res: Response;
  try {
    res = await fetch(`${ZAI_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: timeoutSignal(request.timeoutMs),
      body: JSON.stringify({
        model,
        max_tokens: 2500,
        temperature: 0.3,
        messages: toOpenAIMessages(request),
      }),
    });
  } catch (error) {
    throw new VisionProviderError("error", error instanceof Error ? error.message : String(error));
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message;
    const detail = (message ?? "").toLowerCase();
    throw new VisionProviderError(
      detail.includes("quota") || detail.includes("balance") || res.status === 402
        ? "quota_exhausted"
        : res.status === 429
          ? "rate_limited"
          : "error",
      message ?? `Z.ai HTTP ${res.status}`,
      { status: res.status, retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")) }
    );
  }

  const text = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message
    ?.content;
  if (!text) throw new VisionProviderError("error", "Z.ai returned an empty completion");

  return {
    text,
    tokensUsed: (data as { usage?: { total_tokens?: number } })?.usage?.total_tokens ?? 0,
  };
}

/**
 * The ladder, ordered best → good. Keep this list short and honest: every rung
 * costs a key, a timeout slot and a budget to maintain.
 *
 * Rank rationale (crop-disease photos need fine visual detail + agronomy):
 *   1. Gemini Flash      — strongest multimodal reasoning on a free plan.
 *   2. Nemotron Super VL — 120B vision-language MoE, the best free OpenRouter
 *                          vision model; shares OpenRouter's small daily pool.
 *   3. Gemini Flash-Lite — good enough, ~25x the daily quota of Flash: the
 *                          workhorse once the top two are spent.
 *   4-5. Gemma 4 31B/26B — decent vision inside the same OpenRouter pool; they
 *                          matter when Nemotron is unavailable (free lists rotate).
 *   6. Groq gpt-oss-20b  — text only. Skipped whenever a photo is attached, but
 *                          a cheap second opinion for text-only reports.
 *   7. Cloudflare Llama  — weakest vision, but a large independent free pool
 *                          (10k neurons/day) that survives other providers' caps.
 */
export function getVisionLadder(): VisionTier[] {
  return buildVisionCandidates()
    .filter((tier) => guardModel(tier.provider, tier.model, `vision rung ${tier.id}`) !== null)
    .sort((a, b) => b.quality - a.quality);
}

/**
 * Provider model lists discovered at runtime (src/lib/ai/model-catalog.ts).
 * Absent until the first refresh; until then the curated defaults in
 * ai-models.ts are used unchanged.
 */
let catalogModels: Partial<Record<VisionProvider, string[]>> = {};

/** Apply a catalog snapshot to the ladder (called by ensureVisionLadderFresh). */
export function applyModelCatalog(
  providers: Partial<Record<string, { models: string[] }>>
): void {
  const next: Partial<Record<VisionProvider, string[]>> = {};
  for (const [provider, entry] of Object.entries(providers)) {
    if (entry?.models?.length) next[provider as VisionProvider] = entry.models;
  }
  catalogModels = next;
}

/** Test hook. */
export function resetModelCatalogOverrides(): void {
  catalogModels = {};
}

function modelsFor(provider: VisionProvider, fallback: string[]): string[] {
  const fromCatalog = catalogModels[provider];
  return fromCatalog && fromCatalog.length > 0 ? fromCatalog : fallback;
}

/**
 * Every rung the config asks for, *before* the free-only guard removes any.
 * The dashboard uses this to show which env override got refused; callers that
 * actually want to send requests must use `getVisionLadder()`.
 *
 * Order is deliberately **privacy-first, then capacity**: the three providers
 * that contractually do not train on API inputs (OVHcloud, Groq, Z.ai) come
 * first, then the strongest raw-quality tier (Gemini Flash), then the big free
 * pools that absorb volume. `quality` encodes that order, so a single sort keeps
 * it consistent with the docs.
 */
export function buildVisionCandidates(): VisionTier[] {
  const candidates: VisionTier[] = [];

  // 1. OVHcloud — keyless, EU-hosted, "data is not stored or shared".
  modelsFor("ovh", [OVH_VISION_MODEL, OVH_VISION_FALLBACK_MODEL]).forEach((model, index) => {
    candidates.push({
      id: index === 0 ? "ovh-qwen-vl" : `ovh-vl-${index + 1}`,
      label: index === 0 ? `${model} (OVHcloud)` : `${model} (OVHcloud)`,
      // The second OVH model is a separate per-model quota (2 RPM/IP each), so it
      // ranks with the other no-training rungs rather than at the bottom.
      quality: index === 0 ? 1 : Math.max(0.7, 0.99 - index * 0.02),
      provider: "ovh",
      model,
      budgetKey: "ovh",
      budget: FREE_BUDGETS.ovh,
      supportsImage: true,
      requires: [], // anonymous access works with no key at all
      call: (request) => callOvhTier(model, request),
    });
  });

  // 2. Groq — the free plan's single multimodal model; no training on inputs.
  if (modelsFor("groq", [GROQ_VISION_MODEL]).includes(GROQ_VISION_MODEL)) {
    candidates.push({
      id: "groq-qwen-vl",
      label: "Groq Qwen3.8-27B (vision)",
      quality: 0.98,
      provider: "groq",
      model: GROQ_VISION_MODEL,
      budgetKey: "groq",
      budget: FREE_BUDGETS.groq,
      supportsImage: true,
      requires: ["GROQ_API_KEY"],
      call: (request) => callGroqTier(GROQ_VISION_MODEL, request),
    });
  }

  // 3. Z.ai GLM-4.6V-Flash — free, no training on API inputs.
  modelsFor("zai", [ZAI_VISION_MODEL]).forEach((model, index) => {
    candidates.push({
      id: index === 0 ? "zai-glm-vision" : `zai-glm-vision-${index + 1}`,
      label: `Z.ai ${model}`,
      quality: Math.max(0.6, 0.96 - index * 0.04),
      provider: "zai",
      model,
      budgetKey: "zai",
      budget: FREE_BUDGETS.zai,
      supportsImage: true,
      requires: ["ZAI_API_KEY"],
      call: (request) => callZaiTier(model, request),
    });
  });

  // 4. Gemini Flash — strongest multimodal reasoning, but free-tier data may be
  //    used for training, and the allowance is tiny (~20/day).
  candidates.push({
    id: "gemini-flash",
    label: "Gemini Flash (vision)",
    quality: 0.9,
    provider: "gemini",
    model: GEMINI_VISION_MODEL,
    budgetKey: "gemini",
    budget: FREE_BUDGETS.gemini,
    supportsImage: true,
    requires: ["GEMINI_API_KEY"],
    call: (request) => callGeminiTier(GEMINI_VISION_MODEL, request),
  });

  // 5. OpenRouter `:free` — discovered from its public catalog when possible.
  modelsFor("openrouter", OPENROUTER_FREE_VISION_MODELS).forEach((model, index) => {
    candidates.push({
      id: index === 0 ? "openrouter-nemotron-vl" : `openrouter-free-vl-${index + 1}`,
      label: `OpenRouter ${model.split("/").pop()?.replace(":free", "") ?? "free VL"}`,
      // First OpenRouter model outranks Flash-Lite; the rest are interchangeable
      // backups inside the same pool, so they sit just below it.
      quality: index === 0 ? 0.88 : Math.max(0.55, 0.84 - (index - 1) * 0.03),
      provider: "openrouter",
      model,
      // One shared pool: every :free model draws on the same 20 RPM / 50 RPD.
      budgetKey: "openrouter",
      budget: FREE_BUDGETS.openrouter,
      supportsImage: true,
      requires: ["OPENROUTER_API_KEY"],
      call: (request) => callOpenRouterTier(model, request),
    });
  });

  // 6. Gemini Flash-Lite — the volume workhorse (~25x Flash's daily quota).
  candidates.push({
    id: "gemini-flash-lite",
    label: "Gemini Flash-Lite (vision)",
    quality: 0.86,
    provider: "gemini",
    model: GEMINI_VISION_BULK_MODEL,
    budgetKey: "gemini-bulk",
    budget: FREE_BUDGETS.geminiBulk,
    supportsImage: true,
    requires: ["GEMINI_API_KEY"],
    call: (request) => callGeminiTier(GEMINI_VISION_BULK_MODEL, request),
  });

  // 7. Groq text rung — skipped whenever a photo is attached.
  if (!catalogModels.groq || catalogModels.groq.includes(GROQ_MODEL)) {
    candidates.push({
      id: "groq-gpt-oss",
      label: "Groq gpt-oss-20b (text)",
      quality: 0.6,
      provider: "groq",
      model: GROQ_MODEL,
      budgetKey: "groq",
      budget: FREE_BUDGETS.groq,
      supportsImage: false,
      requires: ["GROQ_API_KEY"],
      call: (request) => callGroqTier(GROQ_MODEL, request),
    });
  }

  // 8. Cloudflare Workers AI — weakest vision, independent free neuron pool.
  modelsFor("cloudflare", [CLOUDFLARE_VISION_MODEL]).forEach((model, index) => {
    candidates.push({
      id: index === 0 ? "cloudflare-llama-vision" : `cloudflare-vision-${index + 1}`,
      label: `Cloudflare ${model.split("/").pop() ?? model}`,
      quality: Math.max(0.4, 0.5 - index * 0.03),
      provider: "cloudflare",
      model,
      budgetKey: "cloudflare",
      budget: FREE_BUDGETS.cloudflare,
      supportsImage: true,
      requires: ["CF_ACCOUNT_ID", "CF_API_TOKEN"],
      call: (request) => callCloudflareTier(model, request),
    });
  });

  return candidates;
}

/**
 * Refresh provider catalogs and apply them to the ladder (max once per 6 h, or
 * on demand with `force`). Best-effort by design: a failed discovery leaves the
 * curated ladder exactly as it was.
 */
export async function ensureVisionLadderFresh(force = false): Promise<void> {
  try {
    const snapshot = await refreshModelCatalog(force);
    applyModelCatalog(snapshot.providers);
  } catch (error) {
    console.warn("[vision] catalog refresh skipped:", error instanceof Error ? error.message : error);
  }
}

// ── Session ─────────────────────────────────────────────────────────────────

export type VisionSkipReason = "no_key" | "text_only" | "rpm" | "rpd" | "cooldown";

export interface VisionAttempt {
  tier: string;
  label: string;
  provider: VisionProvider;
  model: string;
  quality: number;
  ok: boolean;
  /** Why the rung was skipped without calling the provider. */
  skipped?: VisionSkipReason;
  /** Failure kind when the provider was called and failed. */
  failure?: VisionFailureKind;
  status?: number;
  message?: string;
  latencyMs: number;
}

export interface VisionSuccess {
  text: string;
  /** Human-facing badge, e.g. "Gemini Flash (vision)". */
  provider: string;
  /** Canonical provider family — used to pick an independent second opinion. */
  providerKey: VisionProvider;
  model: string;
  tier: string;
  quality: number;
  tokensUsed: number;
  latencyMs: number;
  /** Every rung touched so far, for logs and the API response. */
  attempts: VisionAttempt[];
}

export interface VisionSession {
  /** Try the next usable rung. Returns null when the ladder is exhausted. */
  next(): Promise<VisionSuccess | null>;
  /** Rungs skipped or failed so far. */
  attempts(): VisionAttempt[];
  /** Ids of the rungs not yet tried. */
  remaining(): string[];
}

export function createVisionSession(request: VisionRequest): VisionSession {
  const ladder = request.ladder ?? getVisionLadder();
  const timeoutMs = request.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;
  const attempts: VisionAttempt[] = [];
  let cursor = 0;

  const isConfigured = (tier: VisionTier) => tier.requires.every((name) => !!process.env[name]);

  return {
    attempts: () => attempts,
    remaining: () => ladder.slice(cursor).map((tier) => tier.id),
    async next(): Promise<VisionSuccess | null> {
      while (cursor < ladder.length) {
        const tier = ladder[cursor];
        cursor += 1;

        if (request.hasImage && !tier.supportsImage) {
          attempts.push({ ...baseReport(tier), ok: false, skipped: "text_only", latencyMs: 0 });
          continue;
        }

        if (!isConfigured(tier)) {
          attempts.push({ ...baseReport(tier), ok: false, skipped: "no_key", latencyMs: 0 });
          continue;
        }

        const decision = await claimBudget(tier.budgetKey, tier.budget);
        if (!decision.allowed) {
          attempts.push({
            ...baseReport(tier),
            ok: false,
            skipped: decision.reason ?? "rpd",
            latencyMs: 0,
          });
          continue;
        }

        // Our own global ceiling, independent of any provider: bounds total
        // provider calls per UTC day across every feature (see FREE_BUDGETS.global).
        const global = await claimBudget("global", FREE_BUDGETS.global);
        if (!global.allowed) {
          // The per-provider slot above was reserved but we won't call the
          // provider, so give it back before giving up on the ladder.
          await refundBudget(tier.budgetKey);
          attempts.push({ ...baseReport(tier), ok: false, skipped: "rpd", latencyMs: 0, message: "global daily cap" });
          return null;
        }

        const startedAt = Date.now();
        try {
          const output = await tier.call({ messages: request.messages, systemPrompt: request.systemPrompt, timeoutMs });
          const text = output.text?.trim() ?? "";
          const latencyMs = Date.now() - startedAt;

          if (!text) {
            await noteBudgetOutcome(tier.budgetKey, { status: "error" });
            attempts.push({
              ...baseReport(tier),
              ok: false,
              failure: "error",
              message: "empty completion",
              latencyMs,
            });
            continue;
          }

          await noteBudgetOutcome(tier.budgetKey, { status: "ok" });
          attempts.push({ ...baseReport(tier), ok: true, latencyMs });

          return {
            text,
            provider: tier.label,
            providerKey: tier.provider,
            model: tier.model,
            tier: tier.id,
            quality: tier.quality,
            tokensUsed: output.tokensUsed,
            latencyMs,
            attempts: [...attempts],
          };
        } catch (error) {
          const latencyMs = Date.now() - startedAt;
          const failure =
            error instanceof VisionProviderError
              ? error
              : new VisionProviderError("error", error instanceof Error ? error.message : String(error));

          if (failure.kind === "no_key") {
            // Never reached the provider — give both reservations back.
            await refundBudget(tier.budgetKey);
            await refundBudget("global");
          } else {
            await noteBudgetOutcome(tier.budgetKey, {
              status:
                failure.kind === "quota_exhausted"
                  ? "quota_exhausted"
                  : failure.kind === "rate_limited"
                    ? "rate_limited"
                    : "error",
              retryAfterMs: failure.retryAfterMs,
            });
          }

          attempts.push({
            ...baseReport(tier),
            ok: false,
            failure: failure.kind,
            status: failure.status,
            message: failure.message,
            latencyMs,
          });

          // Fall through to the next rung: a failed provider is exactly why the
          // ladder exists. (Errors are already logged by the caller.)
          continue;
        }
      }

      return null;
    },
  };
}

function baseReport(tier: VisionTier): Omit<VisionAttempt, "ok" | "latencyMs"> {
  return {
    tier: tier.id,
    label: tier.label,
    provider: tier.provider,
    model: tier.model,
    quality: tier.quality,
  };
}

/** Convenience wrapper: first usable rung, no second opinion. */
export async function runVisionLadder(request: VisionRequest): Promise<VisionSuccess | null> {
  return createVisionSession(request).next();
}

/**
 * Which rungs are configured and how much of each free budget is left — for the
 * operator dashboard, so "why is the analyzer on Cloudflare today?" is answerable
 * without reading logs.
 */
export function describeVisionLadder(): Array<{
  id: string;
  label: string;
  provider: VisionProvider;
  model: string;
  quality: number;
  supportsImage: boolean;
  configured: boolean;
}> {
  return getVisionLadder().map((tier) => ({
    id: tier.id,
    label: tier.label,
    provider: tier.provider,
    model: tier.model,
    quality: tier.quality,
    supportsImage: tier.supportsImage,
    configured: tier.requires.every((name) => !!process.env[name]),
  }));
}
