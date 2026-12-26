/**
 * /api/copilot — Agri Wisdom Copilot chat endpoint
 *
 * Security hardening:
 *  - Rate-limited per authenticated user (or IP for anonymous visitors) to
 *    prevent quota drain on the Gemini key.
 *  - Input size limits on message count/length.
 *  - Provider error details are NEVER echoed to clients (they can leak API
 *    key fragments, request URLs, or internal infra info); logged server-side
 *    and replaced with a generic localized message.
 */

import { NextRequest, NextResponse } from "next/server";
import { corsHeaders } from "@/lib/cors";
import { checkRateLimit } from "@/lib/rate-limit";
import { AI_REQUEST_TIMEOUT_MS, freeBudgetFor } from "@/lib/ai-models";
import { claimBudget, noteBudgetOutcome, refundBudget } from "@/lib/ai/provider-budget";
import { generateGeminiContent } from "@/lib/ai/gemini";

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 5000;

export async function OPTIONS(req: NextRequest) {
  return new Response(null, {
    status: 204,
    headers: { ...corsHeaders(req.headers.get("origin"), ["POST"]), "Allow": "POST, OPTIONS" },
  });
}

function json(body: unknown, init?: { status?: number; origin?: string | null }) {
  const { status = 200, origin = null } = init ?? {};
  return NextResponse.json(body, { status, headers: corsHeaders(origin, ["POST"]) });
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");

  try {
    // ── Rate limit: 15 copilot requests / 10 min per caller ──
    const limit = await checkRateLimit(req, "copilot", 15, 10 * 60 * 1000);
    if (!limit.ok) {
      return json(
        { ok: false, error: "অনুরোধের সীমা অতিক্রম করেছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।" },
        { status: 429, origin }
      );
    }

    const { messages = [] } = await req.json();

    if (!Array.isArray(messages) || !messages.length) {
      return json({ ok: false, error: "Messages are required" }, { status: 400, origin });
    }

    if (messages.length > MAX_MESSAGES) {
      return json({ ok: false, error: `সর্বোচ্চ ${MAX_MESSAGES} টি বার্তা পাঠানো যায়` }, { status: 400, origin });
    }
    for (const m of messages) {
      if (typeof m?.content !== "string" || m.content.length > MAX_MESSAGE_LENGTH) {
        return json({ ok: false, error: "অবৈধ বার্তা" }, { status: 400, origin });
      }
    }

    // Call Gemini API for chat response
    const systemInstruction = `
      You are Krishi Progga (Agri Wisdom), the Bangla-first agriculture guide for Bangladeshi farmers.
      You answer in warm, clear, localized Bengali. When asked your name, introduce yourself as Agri Wisdom (Krishi Progga). Never describe the product brand as Agri Wisdom.
      Help with planting seasons, weather alerts, pest guides, and fertilizer dosage.
      Keep answers concise and clear so they are easily understood when read aloud.
    `;

    // Chat spends the same free Gemini project quota as crop-disease diagnosis,
    // so it claims from the shared ledger and degrades to the offline reply
    // rather than using up the analyzer's last requests.
    const globalDecision = await claimBudget("global", freeBudgetFor("global"));
    if (!globalDecision.allowed) {
      return json({
        ok: true,
        text: "দুঃখিত, আজকের ফ্রি এপিআই কোটা শেষ। আগামীকাল আবার চেষ্টা করুন, অথবা ফসল ক্যালেন্ডার ও বাজার মূল্য দেখুন।",
      }, { origin });
    }

    const geminiDecision = await claimBudget("gemini", freeBudgetFor("gemini"));
    if (!geminiDecision.allowed) {
      await refundBudget("global");
      return json({
        ok: true,
        text: "দুঃখিত, আজকের ফ্রি এপিআই কোটা শেষ। আগামীকাল আবার চেষ্টা করুন, অথবা ফসল ক্যালেন্ডার ও বাজার মূল্য দেখুন।",
      }, { origin });
    }

    const outcome = await generateGeminiContent({
      contents: messages.map((m: { role: string; content: string }) => ({
        role: m.role === "user" ? ("user" as const) : ("model" as const),
        parts: [{ text: m.content }],
      })),
      systemInstruction,
      temperature: 0.5,
      maxTokens: 1000,
      // Copilot answers are longer than a diagnostic blurb; allow twice the
      // shared budget before giving up on the provider.
      timeoutMs: AI_REQUEST_TIMEOUT_MS * 2,
    });

    await noteBudgetOutcome("gemini", {
      status: outcome.ok ? "ok" : outcome.reason === "http" && outcome.status === 429 ? "rate_limited" : "error",
    });

    if (!outcome.ok) {
      if (outcome.reason === "no_key") {
        // Offline rule fallback inside copilot if no API key is available
        return json({
          ok: true,
          text: "দুঃখিত, ইন্টারনেট বা এপিআই সংযোগ না থাকায় আমি সরাসরি উত্তর দিতে পারছি না। তবে আপনি ফসল ক্যালেন্ডার এবং লাইভ বাজার মূল্য ট্যাগগুলো দেখতে পারেন!",
        }, { origin });
      }
      // Log provider detail server-side only; never return it to the client.
      console.error(`[copilot] Gemini ${outcome.reason}${outcome.status ? ` HTTP ${outcome.status}` : ""}: ${outcome.message ?? ""}`);
      throw new Error("provider_error");
    }

    const reply = outcome.text || "কোনো উত্তর পাওয়া যায়নি।";
    return json({ ok: true, text: reply }, { origin });
  } catch (error) {
    // Generic, non-leaky failure message (client keeps its graceful UX).
    console.error("[copilot] Error:", error instanceof Error ? error.message : error);
    return json(
      { ok: true, text: "দুঃখিত, উত্তর জেনারেট করতে সমস্যা হচ্ছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" },
      { origin }
    );
  }
}
