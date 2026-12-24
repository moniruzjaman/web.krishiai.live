/**
 * free-only.ts — keep the app on free tiers, by construction
 *
 * The project's premise is "completely free for farmers". Two things can break
 * that promise, and neither is a coding mistake in the usual sense:
 *
 *   1. Someone overrides a model env var to a paid ID (an OpenRouter model
 *      without `:free`, a Gemini Pro/Imagen model) — the request succeeds and
 *      quietly costs money.
 *   2. A provider account has billing enabled, so "free tier" limits stop
 *      applying.
 *
 * (2) cannot be detected from code — see docs/FREE-TIER-RISK.md for the account
 * checks. (1) is enforced here: every model ID the app is about to call is
 * checked against the known-free rules, and anything else is refused unless the
 * operator explicitly opts in with `AI_ALLOW_PAID=true`.
 *
 * Blocked calls are never sent, so a mis-set env var degrades to the next
 * ladder rung instead of spending money.
 */

/** Escape hatch for operators who deliberately moved to paid plans. */
export function paidModelsAllowed(): boolean {
  return process.env.AI_ALLOW_PAID === "true";
}

export type ModelProvider = "gemini" | "openrouter" | "groq" | "cloudflare" | "ovh" | "zai";

export interface ModelPolicyResult {
  allowed: boolean;
  /** Why the model was refused (present only when `allowed` is false). */
  reason?: string;
}

/**
 * Gemini free tier: Flash / Flash-Lite are free of charge; **Pro, Imagen and
 * Veo are "Not available" on the free tier**, and paid-only previews (e.g. the
 * "Argon" generation) are billed per token. Anything matching those is refused.
 */
const GEMINI_PAID = [/gemini[^/]*\bpro\b/i, /\bimagen\b/i, /\bveo\b/i, /\bargon\b/i];

/** Cloudflare's free neuron allocation excludes its frontier models. */
const CLOUDFLARE_PAID = [/\bglm-5/i, /deepseek-v4/i, /kimi-k2/i, /\bgpt-oss-120b\b/i];

export function checkModelAllowed(provider: ModelProvider, model: string): ModelPolicyResult {
  if (paidModelsAllowed()) return { allowed: true };

  const id = (model || "").trim();
  if (!id) return { allowed: false, reason: "empty model id" };

  switch (provider) {
    case "openrouter":
      // Every $0 OpenRouter model ends in ":free". Without the suffix the
      // request is billed against account credit.
      return id.endsWith(":free")
        ? { allowed: true }
        : { allowed: false, reason: "OpenRouter model without ':free' is billed per token" };
    case "gemini":
      return GEMINI_PAID.some((rule) => rule.test(id))
        ? { allowed: false, reason: "Gemini Pro/Imagen/Veo are not on the free tier" }
        : { allowed: true };
    case "cloudflare":
      return CLOUDFLARE_PAID.some((rule) => rule.test(id))
        ? { allowed: false, reason: "Cloudflare frontier models are excluded from the free neuron allocation" }
        : { allowed: true };
    case "groq":
    case "ovh":
    case "zai":
      // Free plans only: exceeding a limit returns 429, there is nothing to bill
      // unless the operator upgraded the account (undetectable from here).
      return { allowed: true };
    default:
      return { allowed: false, reason: `unknown provider ${String(provider)}` };
  }
}

/**
 * Convenience wrapper used by call sites: returns the model to use, or null
 * after logging once, so a blocked rung is skipped rather than called.
 */
export function guardModel(provider: ModelProvider, model: string, context: string): string | null {
  const verdict = checkModelAllowed(provider, model);
  if (!verdict.allowed) {
    console.warn(
      `[ai] Refusing ${context}: ${provider} model "${model}" is not free (${verdict.reason}). ` +
        `Set AI_ALLOW_PAID=true only if you have moved to a paid plan.`
    );
    return null;
  }
  return model;
}
