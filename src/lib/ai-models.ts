/**
 * ai-models.ts — Single source of truth for AI provider model IDs and timeouts
 *
 * Every provider call site (ai-client, hybrid-analysis, /api/chat, /api/copilot)
 * used to hardcode its own model string. That meant a provider deprecation
 * required edits in four files, and the README's model table could drift away
 * from what the code actually calls.
 *
 * Override any value with an environment variable — no code change needed.
 */

/** Google Gemini — primary provider (text, vision, PDF/doc analysis). */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

/** OpenRouter — chat/text fallback tier. */
export const OPENROUTER_CHAT_MODEL =
  process.env.OPENROUTER_CHAT_MODEL || "google/gemini-3.5-flash-preview-05-20";

/** OpenRouter — vision model used by the hybrid consensus engine. */
export const OPENROUTER_VISION_MODEL =
  process.env.OPENROUTER_VISION_MODEL || "qwen/qwen2.5-vl-72b-instruct:free";

/** OpenRouter — text model used by the hybrid consensus engine. */
export const OPENROUTER_TEXT_MODEL =
  process.env.OPENROUTER_TEXT_MODEL || "qwen/qwen2.5-72b-instruct:free";

/** Groq — fast text tier / tiebreaker. Text-only. */
export const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.1-8b-instant";

/**
 * Default per-provider request budget. Every outbound provider call must be
 * cancellable: an un-timed-out fetch used to consume the whole serverless
 * function budget and skip the offline fallback entirely.
 */
export const AI_REQUEST_TIMEOUT_MS = Number(process.env.AI_REQUEST_TIMEOUT_MS) || 8_000;

/** Shared abortable signal helper — keeps provider calls from outliving the route. */
export function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}
