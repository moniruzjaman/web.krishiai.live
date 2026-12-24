/**
 * gemini.ts — one Gemini client for the whole app
 *
 * Before this module there were four independent Gemini integrations
 * (`ai-client`, `hybrid-analysis`, `/api/chat`, `/api/copilot`) with their own
 * fetch calls, timeouts, error handling and model strings. A model change or a
 * provider quirk had to be fixed in four places, and they had already drifted
 * (15s vs no timeout vs a Promise.race that didn't cancel anything).
 *
 * Everything Gemini now goes through `generateGeminiContent`, which:
 *   - sends the key in the `x-goog-api-key` header (never in a query string),
 *   - always sets an AbortSignal timeout,
 *   - joins multi-part responses (Gemini splits long answers across parts),
 *   - returns a discriminated result instead of throwing, so each caller keeps
 *     its own fallback policy.
 */

import { AI_REQUEST_TIMEOUT_MS, GEMINI_MODEL, timeoutSignal } from "@/lib/ai-models";
import { checkModelAllowed } from "@/lib/ai/free-only";

export interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiCallOptions {
  contents: GeminiContent[];
  systemInstruction?: string;
  temperature?: number;
  maxTokens?: number;
  /** Overrides the default per-request budget. */
  timeoutMs?: number;
  model?: string;
}

export type GeminiFailureReason = "no_key" | "policy" | "http" | "empty" | "network";

export type GeminiOutcome =
  | { ok: true; text: string; tokensUsed: number; model: string }
  | { ok: false; reason: GeminiFailureReason; status?: number; message?: string };

/** Pure request builder — exported so it can be unit tested without network. */
export function buildGeminiRequest(options: GeminiCallOptions): {
  url: string;
  body: Record<string, unknown>;
} {
  const model = options.model ?? GEMINI_MODEL;
  const body: Record<string, unknown> = {
    contents: options.contents,
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens ?? 1024,
    },
  };
  if (options.systemInstruction) {
    body.systemInstruction = { parts: [{ text: options.systemInstruction }] };
  }
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    body,
  };
}

/** Gemini returns `parts: [{text}, {text}]`; joining avoids truncated answers. */
export function extractGeminiText(data: unknown): string {
  const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates;
  const parts = candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => part?.text ?? "")
    .join("\n")
    .trim();
}

export async function generateGeminiContent(options: GeminiCallOptions): Promise<GeminiOutcome> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, reason: "no_key" };

  // Free-only policy: a paid Gemini model (Pro/Imagen/Veo) smuggled in through an
  // env override is refused here rather than billed. See ai/free-only.ts.
  const policy = checkModelAllowed("gemini", options.model ?? GEMINI_MODEL);
  if (!policy.allowed) {
    return { ok: false, reason: "policy", message: policy.reason };
  }

  const { url, body } = buildGeminiRequest(options);

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: timeoutSignal(options.timeoutMs ?? AI_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    return {
      ok: false,
      reason: "network",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message;
    return { ok: false, reason: "http", status: res.status, message };
  }

  const text = extractGeminiText(data);
  if (!text) return { ok: false, reason: "empty" };

  return {
    ok: true,
    text,
    tokensUsed: (data as { usageMetadata?: { totalTokenCount?: number } })?.usageMetadata
      ?.totalTokenCount ?? 0,
    model: options.model ?? GEMINI_MODEL,
  };
}
