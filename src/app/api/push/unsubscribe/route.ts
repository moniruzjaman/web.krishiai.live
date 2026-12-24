/**
 * /api/push/unsubscribe — Remove a Web Push subscription
 * Body: { endpoint }
 *
 * Ownership model: the endpoint URL is an unguessable capability minted by the
 * browser's push service, and anonymous farmers have no user id to match on.
 * We therefore validate the endpoint strictly (https + known push-service host)
 * and delete through the service-role client, while RLS keeps anon clients from
 * bulk-deleting subscriptions directly.
 */

import { NextRequest } from "next/server";
import { corsNextResponse, handleOptions } from "@/lib/cors";
import { createClient } from "@/lib/supabase/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";

/** Hosts used by real browser push services (FCM, Mozilla autopush, Apple, WNS). */
const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".googleapis.com",
  ".mozilla.com",
  ".mozilla.org",
  ".push.apple.com",
  ".notify.windows.com",
];

function isTrustedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export async function OPTIONS(req: NextRequest) {
  return handleOptions(req.headers.get("origin"), ["POST", "OPTIONS"]);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");

  let body: { endpoint?: string };
  try {
    body = await req.json();
  } catch {
    return corsNextResponse({ ok: false, error: "Invalid JSON body" }, { status: 400, origin });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint) {
    return corsNextResponse({ ok: false, error: "endpoint is required" }, { status: 400, origin });
  }
  if (!isTrustedPushEndpoint(endpoint)) {
    return corsNextResponse({ ok: false, error: "Unsupported push endpoint" }, { status: 400, origin });
  }

  // Signed-in users delete through their own session (RLS: auth.uid() = user_id).
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { error } = await supabase
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint)
        .eq("user_id", user.id);
      if (error) {
        console.error("[push/unsubscribe] delete failed:", error.message);
        return corsNextResponse({ ok: false, error: "Could not remove subscription" }, { status: 500, origin });
      }
      return corsNextResponse({ ok: true }, { origin });
    }
  } catch (err) {
    console.error("[push/unsubscribe] session lookup failed:", err instanceof Error ? err.message : err);
  }

  // Anonymous device: service-role delete, scoped to the exact endpoint and to
  // rows that have no owner (never touches a signed-in user's subscription).
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return corsNextResponse({ ok: false, error: "Push is not configured" }, { status: 503, origin });
  }

  const admin = createServiceClient(supabaseUrl, serviceKey);
  const { error } = await admin
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .is("user_id", null);

  if (error) {
    console.error("[push/unsubscribe] admin delete failed:", error.message);
    return corsNextResponse({ ok: false, error: "Could not remove subscription" }, { status: 500, origin });
  }

  return corsNextResponse({ ok: true }, { origin });
}
