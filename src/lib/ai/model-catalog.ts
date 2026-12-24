/**
 * model-catalog.ts — discover which models are free *today*
 *
 * Free tiers churn hard. During 2026 alone: Groq retired its whole Llama line,
 * OpenRouter's free vision list changed at least three times, Qwen left
 * OpenRouter's free tier, Gemini 2.5 was replaced by 3.x, Cloudflare moved seven
 * frontier models out of its free neuron allocation. A hardcoded model ID is
 * therefore a time bomb — the ladder keeps working, but that rung starts failing.
 *
 * This module asks each provider's own catalog what it currently offers, and
 * keeps only what is verifiably free:
 *
 *   OpenRouter  GET /api/v1/models  — public; `pricing.prompt/completion == "0"`
 *                                     and `architecture.input_modalities` has
 *                                     "image" → free vision models, discovered.
 *   Gemini      GET /v1beta/models  — existence check for our curated Flash /
 *                                     Flash-Lite IDs (the API exposes no price,
 *                                     so "free" stays a curated judgement).
 *   Groq        GET /openai/v1/models — existence check (retired IDs vanish).
 *   Cloudflare  GET /accounts/:id/ai/models/search — existence check.
 *   OVHcloud    GET {OVH_BASE_URL}/models — anonymous, no key.
 *   Z.ai        GET {ZAI_BASE_URL}/models — existence check when a key is set.
 *
 * Discovery can only *remove* rungs or reorder them; it never adds a model that
 * the free-only guard (`free-only.ts`) has not blessed, and if every catalog call
 * fails the curated defaults are used unchanged. That means the worst case is
 * "behaves like before", not "diagnosis stops".
 *
 * Results are cached for 6 h per instance (and re-checked on demand through
 * GET /api/ai/catalog).
 */

import {
  CLOUDFLARE_VISION_MODEL,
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
} from "../ai-models";

export type CatalogProvider = "openrouter" | "gemini" | "groq" | "cloudflare" | "ovh" | "zai";

export interface ProviderCatalog {
  provider: CatalogProvider;
  /** Model IDs to use, best first. */
  models: string[];
  /** `catalog` = read from the provider API, `curated` = shipped defaults. */
  source: "catalog" | "curated" | "merged";
  checkedAt: number;
  /** Human-readable reason when the catalog could not be read. */
  note?: string;
}

export interface CatalogSnapshot {
  checkedAt: number;
  providers: Record<CatalogProvider, ProviderCatalog>;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 3_000;

let cached: CatalogSnapshot | null = null;
let inFlight: Promise<CatalogSnapshot> | null = null;

function nowIso(ts: number): string {
  return new Date(ts).toISOString();
}

async function getJson<T>(url: string, init: RequestInit = {}): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "application/json", ...(init.headers ?? {}) },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ── OpenRouter: genuinely discoverable ──────────────────────────────────────

interface OpenRouterModel {
  id?: string;
  created?: number;
  context_length?: number;
  pricing?: { prompt?: string | number; completion?: string | number };
  architecture?: { input_modalities?: string[]; modality?: string };
}

/** Families worth ranking above generic free VLMs for crop-disease photos. */
const VISION_PREFERENCE = [
  /nemotron.*super.*vl/i,
  /qwen.*vl/i,
  /nemotron.*omni/i,
  /gemma/i,
  /particle/i,
];

function rankOpenRouterVision(id: string, contextLength: number, created: number): number {
  const preference = VISION_PREFERENCE.findIndex((rule) => rule.test(id));
  // Lower is better: known-good family first, then bigger context, then newer.
  return (preference === -1 ? VISION_PREFERENCE.length : preference) * 1e9 - contextLength * 10 - created / 1e6;
}

/**
 * Public, no key required. Exported for tests: the filter is the whole point —
 * "$0 in and out" plus "accepts images" plus the `:free` suffix OpenRouter uses
 * to mark models that do not touch account credit.
 */
export function pickFreeOpenRouterVisionModels(payload: { data?: OpenRouterModel[] } | null): string[] {
  const list = payload?.data;
  if (!Array.isArray(list)) return [];

  return list
    .filter((model): model is OpenRouterModel & { id: string } => typeof model?.id === "string")
    .filter((model) => {
      const prompt = Number(model.pricing?.prompt ?? NaN);
      const completion = Number(model.pricing?.completion ?? NaN);
      if (!(prompt === 0 && completion === 0)) return false;
      const modalities = model.architecture?.input_modalities ?? [];
      const readsImages =
        modalities.includes("image") || (model.architecture?.modality ?? "").includes("image");
      if (!readsImages) return false;
      return model.id.endsWith(":free");
    })
    .sort(
      (a, b) =>
        rankOpenRouterVision(a.id, a.context_length ?? 0, a.created ?? 0) -
        rankOpenRouterVision(b.id, b.context_length ?? 0, b.created ?? 0)
    )
    .map((model) => model.id);
}

async function discoverOpenRouter(): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  const payload = await getJson<{ data?: OpenRouterModel[] }>("https://openrouter.ai/api/v1/models");
  const models = pickFreeOpenRouterVisionModels(payload);

  if (models.length === 0) {
    return {
      provider: "openrouter",
      models: OPENROUTER_FREE_VISION_MODELS,
      source: "curated",
      checkedAt,
      note: payload ? "no free vision models found in the catalog" : "catalog unreachable",
    };
  }

  // Keep any curated free model the catalog also lists (so a curated favourite
  // that the ranker pushed down still gets tried), then the discovered ones.
  const curated = OPENROUTER_FREE_VISION_MODELS.filter((model) => models.includes(model));
  const merged = [...new Set([...curated, ...models])];

  return { provider: "openrouter", models: merged, source: "merged", checkedAt };
}

// ── Providers where the catalog only tells us what still exists ─────────────

async function geminiCatalog(apiKey: string | undefined): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  const curated = Array.from(new Set([GEMINI_VISION_MODEL, GEMINI_VISION_BULK_MODEL]));
  if (!apiKey) {
    return { provider: "gemini", models: curated, source: "curated", checkedAt, note: "GEMINI_API_KEY not set" };
  }

  const payload = await getJson<{ models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> }>(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  );
  const available = new Set(
    (payload?.models ?? [])
      .filter((model) => (model.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((model) => (model.name ?? "").replace(/^models\//, ""))
      .filter(Boolean)
  );

  if (available.size === 0) {
    return { provider: "gemini", models: curated, source: "curated", checkedAt, note: "catalog unreachable" };
  }

  const surviving = curated.filter((model) => available.has(model));
  // Never leave the ladder without a Gemini rung: falling back to a model the
  // catalog did not list is better than no Gemini at all, and the provider's own
  // 404/400 is handled by the ledger.
  return {
    provider: "gemini",
    models: surviving.length > 0 ? surviving : curated,
    source: surviving.length > 0 ? "catalog" : "curated",
    checkedAt,
    note: surviving.length === 0 ? "curated Gemini vision models were not listed by the API" : undefined,
  };
}

async function groqCatalog(apiKey: string | undefined): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  const curated = Array.from(new Set([GROQ_VISION_MODEL, GROQ_MODEL]));
  if (!apiKey) {
    return { provider: "groq", models: curated, source: "curated", checkedAt, note: "GROQ_API_KEY not set" };
  }

  const payload = await getJson<{ data?: Array<{ id?: string }> }>("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const available = new Set((payload?.data ?? []).map((model) => model.id).filter(Boolean) as string[]);
  if (available.size === 0) {
    return { provider: "groq", models: curated, source: "curated", checkedAt, note: "catalog unreachable" };
  }

  const surviving = curated.filter((model) => available.has(model));
  return {
    provider: "groq",
    models: surviving,
    source: surviving.length > 0 ? "catalog" : "curated",
    checkedAt,
    note:
      surviving.length === 0
        ? "Groq no longer serves these IDs — set GROQ_VISION_MODEL / GROQ_MODEL"
        : surviving.length < curated.length
          ? "some curated Groq IDs are gone (retired)"
          : undefined,
  };
}

async function cloudflareCatalog(): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  // Mirrors the shipped ladder exactly, so a failed check cannot change it.
  const curated = [CLOUDFLARE_VISION_MODEL];
  const accountId = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  if (!accountId || !token) {
    return {
      provider: "cloudflare",
      models: curated,
      source: "curated",
      checkedAt,
      note: "CF_ACCOUNT_ID / CF_API_TOKEN not set",
    };
  }

  const payload = await getJson<{ result?: Array<{ name?: string }> }>(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models/search?per_page=200`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const available = new Set((payload?.result ?? []).map((model) => model.name).filter(Boolean) as string[]);
  if (available.size === 0) {
    return { provider: "cloudflare", models: curated, source: "curated", checkedAt, note: "catalog unreachable" };
  }

  const surviving = curated.filter((model) => available.has(model));
  return {
    provider: "cloudflare",
    models: surviving.length > 0 ? surviving : curated,
    source: surviving.length > 0 ? "catalog" : "curated",
    checkedAt,
    note: surviving.length < curated.length ? "some curated Cloudflare vision IDs are unavailable" : undefined,
  };
}

async function ovhCatalog(): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  const curated = Array.from(new Set([OVH_VISION_MODEL, OVH_VISION_FALLBACK_MODEL]));
  const apiKey = process.env.OVH_AI_ENDPOINTS_API_KEY;

  // Anonymous access works without a key, which is exactly what makes OVH the
  // one rung that functions on a deployment with no secrets at all.
  const payload = await getJson<{ data?: Array<{ id?: string }> }>(
    `${OVH_BASE_URL}/models`,
    apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}
  );
  const available = new Set((payload?.data ?? []).map((model) => model.id).filter(Boolean) as string[]);
  if (available.size === 0) {
    return { provider: "ovh", models: curated, source: "curated", checkedAt, note: "catalog unreachable" };
  }

  // Discover extra vision models by name pattern (Qwen *-VL, and the multimodal
  // Qwen3.x family), then keep the curated ones at the front.
  const discovered = Array.from(available)
    .filter((id) => /qwen.*vl|qwen-?3\.[0-9]|mistral-small-3/i.test(id))
    .filter((id) => !curated.includes(id));

  const models = [...curated.filter((model) => available.has(model)), ...discovered];
  return {
    provider: "ovh",
    models: models.length > 0 ? models : curated,
    source: models.length > 0 ? "catalog" : "curated",
    checkedAt,
    note: models.length === 0 ? "no curated OVH vision model is listed" : undefined,
  };
}

async function zaiCatalog(apiKey: string | undefined): Promise<ProviderCatalog> {
  const checkedAt = Date.now();
  const curated = [ZAI_VISION_MODEL];
  if (!apiKey) {
    return { provider: "zai", models: curated, source: "curated", checkedAt, note: "ZAI_API_KEY not set" };
  }

  const payload = await getJson<{ data?: Array<{ id?: string }> }>(`${ZAI_BASE_URL}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const available = new Set((payload?.data ?? []).map((model) => model.id).filter(Boolean) as string[]);
  if (available.size === 0) {
    return { provider: "zai", models: curated, source: "curated", checkedAt, note: "catalog unreachable" };
  }

  // Z.ai prices several GLM *-Flash models free; prefer a vision "V" Flash model
  // when one is listed, otherwise keep the curated ID.
  const freeFlashVision = Array.from(available).filter((id) => /glm-.*v.*flash/i.test(id));
  const models = freeFlashVision.length > 0
    ? [...new Set([...curated.filter((model) => available.has(model)), ...freeFlashVision])]
    : curated.filter((model) => available.has(model));

  return {
    provider: "zai",
    models: models.length > 0 ? models : curated,
    source: freeFlashVision.length > 0 ? "catalog" : "curated",
    checkedAt,
    note: models.length === 0 ? "curated Z.ai model is not listed" : undefined,
  };
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Read every provider catalog in parallel. Cached for 6 h; pass `force` to
 * bypass (used by GET /api/ai/catalog and by operators after a provider change).
 */
export async function refreshModelCatalog(force = false): Promise<CatalogSnapshot> {
  if (!force && cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) return cached;
  if (inFlight && !force) return inFlight;

  const run = (async () => {
    const [openrouter, gemini, groq, cloudflare, ovh, zai] = await Promise.all([
      discoverOpenRouter(),
      geminiCatalog(process.env.GEMINI_API_KEY),
      groqCatalog(process.env.GROQ_API_KEY),
      cloudflareCatalog(),
      ovhCatalog(),
      zaiCatalog(process.env.ZAI_API_KEY),
    ]);

    const snapshot: CatalogSnapshot = {
      checkedAt: Date.now(),
      providers: { openrouter, gemini, groq, cloudflare, ovh, zai },
    };
    cached = snapshot;
    console.warn(
      `[catalog] refreshed ${nowIso(snapshot.checkedAt)}: ` +
        Object.values(snapshot.providers)
          .map((entry) => `${entry.provider}=${entry.models.length}/${entry.source}`)
          .join(" ")
    );
    return snapshot;
  })();

  inFlight = run;
  try {
    return await run;
  } finally {
    inFlight = null;
  }
}

/** Last snapshot without touching the network (may be null on a cold start). */
export function peekModelCatalog(): CatalogSnapshot | null {
  return cached;
}

/** Test hook: forget the cached snapshot. */
export function resetModelCatalog(): void {
  cached = null;
  inFlight = null;
}
