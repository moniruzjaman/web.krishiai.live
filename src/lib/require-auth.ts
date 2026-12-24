/**
 * require-auth.ts — Server-side authentication guard for privileged API routes
 *
 * The /api/dashboard/* surface exposes internal orchestration telemetry,
 * provider configuration and deployment history. It must only be reachable by
 * signed-in users (the dashboard UI itself is a client component that calls
 * these endpoints with the Supabase session cookie attached).
 */

import { NextRequest } from "next/server";
import { createClient } from "./supabase/server";

export interface AuthContext {
  userId: string;
  email?: string;
}

/** Comma-separated allowlist of operator emails (or user ids) for telemetry. */
function operatorAllowlist(): string[] {
  return (process.env.OPERATOR_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Operator gate for internal telemetry (/api/dashboard/*).
 *
 * Being merely signed in is not enough to read provider configuration,
 * orchestration counters and deployment metadata. When OPERATOR_EMAILS is set,
 * only those accounts pass. When it is unset (fresh clones, previews) any
 * authenticated user is allowed, which keeps local/dev usable — set the env var
 * in production.
 */
export async function requireOperator(
  request: NextRequest
): Promise<{ ok: true; user: AuthContext } | { ok: false; status: 401 | 403 }> {
  const user = await getAuthedUser(request);
  if (!user) return { ok: false, status: 401 };

  const allowlist = operatorAllowlist();
  if (allowlist.length === 0) return { ok: true, user };

  const identifiers = [user.userId.toLowerCase(), (user.email ?? "").toLowerCase()];
  return identifiers.some((id) => id && allowlist.includes(id))
    ? { ok: true, user }
    : { ok: false, status: 403 };
}

/**
 * Resolve the caller's Supabase session from request cookies.
 * Returns null when unauthenticated or when Supabase isn't configured.
 */
export async function getAuthedUser(
  request: NextRequest
): Promise<AuthContext | null> {
  void request; // session lives in cookies; request object kept for API symmetry
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.id) return null;
    return { userId: user.id, email: user.email };
  } catch {
    return null;
  }
}
