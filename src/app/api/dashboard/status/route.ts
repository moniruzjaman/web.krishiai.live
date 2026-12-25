/**
 * /api/dashboard/status — System Status for OpenRouter Dashboard
 *
 * Returns provider health, DB connectivity, and orchestration stats.
 */

import { NextRequest } from "next/server";
import { handleOptions, corsNextResponse } from "@/lib/cors";
import { getOrchestrationStats, getTaskRoutingMap } from "@/lib/openrouter";
import { requireOperator } from "@/lib/require-auth";
import { GEMINI_MODEL, GROQ_MODEL, OPENROUTER_CHAT_MODEL } from "@/lib/ai-models";
import { buildVisionCandidates, describeVisionLadder } from "@/lib/ai/vision";
import { getBudgetSnapshot } from "@/lib/ai/provider-budget";
import { checkModelAllowed, paidModelsAllowed, type ModelProvider } from "@/lib/ai/free-only";
import { APP_VERSION } from "@/lib/version";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request.headers.get("origin"), ["GET"])
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin")

  // Operator guard: telemetry is internal (OPERATOR_EMAILS allowlist).
  const access = await requireOperator(request);
  if (!access.ok) {
    return corsNextResponse(
      { ok: false, error: access.status === 403 ? "Forbidden" : "Unauthorized" },
      { status: access.status, origin, methods: ["GET"] }
    );
  }

  // Check Supabase connectivity
  let dbStatus = 'unknown'
  let dbLatency = 0
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (supabaseUrl) {
      const start = Date.now()
      const res = await fetch(`${supabaseUrl}/rest/v1/`, {
        method: 'HEAD',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
        },
        signal: AbortSignal.timeout(5000),
      })
      dbLatency = Date.now() - start
      dbStatus = res.ok ? 'connected' : 'error'
    } else {
      dbStatus = 'not_configured'
    }
  } catch {
    dbStatus = 'unreachable'
  }

  // Check AI provider API key availability
  const providerKeys = {
    gemini: !!process.env.GEMINI_API_KEY,
    openrouter: !!process.env.OPENROUTER_API_KEY,
    groq: !!process.env.GROQ_API_KEY,
  }

  // Get orchestration stats (in-memory)
  const orchestration = getOrchestrationStats()
  const routingMap = getTaskRoutingMap()

  return corsNextResponse(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      version: APP_VERSION,
      database: {
        status: dbStatus,
        latencyMs: dbLatency,
        provider: 'supabase',
      },
      providers: {
        gemini: {
          keyConfigured: providerKeys.gemini,
          health: orchestration.providers.find(p => p.name === 'gemini')?.status || 'healthy',
          model: GEMINI_MODEL,
        },
        openrouter: {
          keyConfigured: providerKeys.openrouter,
          health: orchestration.providers.find(p => p.name === 'openrouter')?.status || 'healthy',
          model: OPENROUTER_CHAT_MODEL,
        },
        groq: {
          keyConfigured: providerKeys.groq,
          health: orchestration.providers.find(p => p.name === 'groq')?.status || 'healthy',
          model: GROQ_MODEL,
        },
      },
      orchestration: {
        totalCalls: orchestration.totalCalls,
        totalTokens: orchestration.totalTokens,
        healthyProviders: orchestration.healthyProviders,
        degradedProviders: orchestration.degradedProviders,
        downProviders: orchestration.downProviders,
        taskRoutingMap: routingMap,
      },
      // Free-tier vision ladder: order, configuration and the remaining
      // per-provider budget. Answers "why is the analyzer on the weakest model
      // today?" without digging through logs.
      vision: {
        ladder: describeVisionLadder(),
        budgets: await getBudgetSnapshot(),
      },
      // Free-only policy: a non-empty `blocked` list means an env override is
      // pointing at a paid model, which the app refuses to call.
      policy: {
        paidModelsAllowed: paidModelsAllowed(),
        blocked: buildVisionCandidates()
          .map((rung) => ({
            id: rung.id,
            model: rung.model,
            verdict: checkModelAllowed(rung.provider as ModelProvider, rung.model),
          }))
          .filter((entry) => !entry.verdict.allowed)
          .map(({ id, model, verdict }) => ({ id, model, reason: verdict.reason })),
      },
      deployment: {
        platform: 'vercel',
        region: 'hkg1',
        framework: 'nextjs-16',
        runtime: 'nodejs',
      },
    },
    { origin, methods: ['GET'], headers: { 'Cache-Control': 'private, no-store' } }
  )
}
