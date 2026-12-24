/**
 * /api/ai/catalog — "what is free today?"
 *
 * Reads each provider's own model catalog and returns the list of free,
 * vision-capable models the analyzer will use, plus the ladder that results after
 * the free-only guard. Free tiers rotate models constantly (see
 * src/lib/ai/model-catalog.ts), so this is the endpoint to check — or to cron —
 * instead of trusting a hardcoded list.
 *
 * Auth: an operator session in OPERATOR_EMAILS, or `Authorization: Bearer
 * $CRON_SECRET` so a scheduled job can warm the cache and alert on changes.
 *
 * Query: `?force=1` bypasses the 6-hour cache.
 */

import { NextRequest } from "next/server";
import { corsNextResponse, handleOptions } from "@/lib/cors";
import { requireOperator } from "@/lib/require-auth";
import { refreshModelCatalog, type CatalogSnapshot } from "@/lib/ai/model-catalog";
import { applyModelCatalog, describeVisionLadder } from "@/lib/ai/vision";
import { checkModelAllowed, paidModelsAllowed, type ModelProvider } from "@/lib/ai/free-only";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request.headers.get("origin"), ["GET"]);
}

function isCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");

  if (!isCron(request)) {
    const access = await requireOperator(request);
    if (!access.ok) {
      return corsNextResponse(
        { ok: false, error: access.status === 403 ? "Forbidden" : "Unauthorized" },
        { status: access.status, origin, methods: ["GET"] }
      );
    }
  }

  const force = new URL(request.url).searchParams.get("force") === "1";

  let snapshot: CatalogSnapshot | null = null;
  let error: string | undefined;
  try {
    snapshot = await refreshModelCatalog(force);
    applyModelCatalog(snapshot.providers);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const providers = snapshot
    ? Object.values(snapshot.providers).map((entry) => ({
        provider: entry.provider,
        models: entry.models,
        source: entry.source,
        checkedAt: new Date(entry.checkedAt).toISOString(),
        note: entry.note,
      }))
    : [];

  return corsNextResponse(
    {
      ok: !error,
      error,
      forced: force,
      // Discovery can only narrow or reorder the ladder; a failed refresh leaves
      // the curated defaults in place, which is what `ladder` shows below.
      providers,
      ladder: describeVisionLadder().map((rung) => ({
        ...rung,
        free: checkModelAllowed(rung.provider as ModelProvider, rung.model).allowed,
      })),
      policy: { paidModelsAllowed: paidModelsAllowed() },
    },
    { origin, methods: ["GET"], headers: { "Cache-Control": "private, no-store" } }
  );
}
