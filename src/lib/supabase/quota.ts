import { cookies } from 'next/headers'
import { createClient } from './server'

export interface QuotaStatus {
  feature: string
  used: number
  dailyLimit: number
  monthlyLimit: number
  remaining: number
  isExceeded: boolean
}

/**
 * Anonymous visitors get a reduced free tier. Enforcement happens *before* the
 * provider call (it used to happen only in logUsage, i.e. after the money was
 * already spent).
 */
export const ANON_DAILY_LIMIT = 10
export const ANON_MONTHLY_LIMIT = 100

const anonBuckets = new Map<string, { day: number; month: number; dayCount: number; monthCount: number }>()

function anonKey(fingerprint: string, feature: string): string {
  return `${fingerprint}:${feature}`
}

async function anonFingerprint(): Promise<string> {
  try {
    const jar = await cookies()
    // Vercel/Cloudflare can inject a client-IP hint cookie; when they don't,
    // the previous code fell back to one *global* bucket, which throttled all
    // anonymous users in the world to 10 requests/day combined.
    const raw = jar.get('__client_ip')?.value || jar.get('__cf_ip')?.value
    if (raw) return raw
  } catch {
    /* outside a request context (unit tests / local scripts) */
  }
  return 'shared-fallback'
}

function checkAnonBucket(key: string, now: Date): { allowed: boolean; dayCount: number; monthCount: number } {
  const day = now.getUTCDate() + now.getUTCMonth() * 32
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth()
  const existing = anonBuckets.get(key)
  const bucket =
    !existing || existing.month !== month
      ? { day, month, dayCount: 0, monthCount: 0 }
      : existing.day !== day
        ? { ...existing, day, dayCount: 0 }
        : existing

  const allowed = bucket.dayCount < ANON_DAILY_LIMIT && bucket.monthCount < ANON_MONTHLY_LIMIT
  if (allowed) {
    bucket.dayCount += 1
    bucket.monthCount += 1
  }
  anonBuckets.set(key, bucket)
  return { allowed, dayCount: bucket.dayCount, monthCount: bucket.monthCount }
}

/**
 * Resolve the caller's Supabase user id from request cookies when the route
 * didn't pass one explicitly. Without this, a logged-in user could bypass
 * their quota simply by omitting `userId` from the request body — every
 * request would fall into the unlimited anonymous bucket.
 */
async function resolveUserId(userId?: string): Promise<string | undefined> {
  if (userId) return userId
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    return user?.id ?? undefined
  } catch {
    return undefined
  }
}

export async function checkQuota(
  feature: string,
  userId?: string
): Promise<{ allowed: boolean; status: QuotaStatus }> {
  const resolvedId = await resolveUserId(userId)

  // Genuinely anonymous visitors: enforced in-memory per client fingerprint.
  if (!resolvedId) {
    const fingerprint = await anonFingerprint()
    const bucket = checkAnonBucket(anonKey(fingerprint, feature), new Date())
    return {
      allowed: bucket.allowed,
      status: {
        feature,
        used: bucket.dayCount,
        dailyLimit: ANON_DAILY_LIMIT,
        monthlyLimit: ANON_MONTHLY_LIMIT,
        remaining: Math.max(0, ANON_DAILY_LIMIT - bucket.dayCount),
        isExceeded: !bucket.allowed
      }
    }
  }

  let supabase
  try {
    supabase = await createClient()
  } catch {
    // Supabase isn't configured (local dev) — don't block the feature.
    return {
      allowed: true,
      status: { feature, used: 0, dailyLimit: ANON_DAILY_LIMIT, monthlyLimit: ANON_MONTHLY_LIMIT, remaining: ANON_DAILY_LIMIT, isExceeded: false }
    }
  }

  // Get user's tier
  const { data: profile } = await supabase
    .from('profiles')
    .select('quota_tier')
    .eq('id', resolvedId)
    .maybeSingle()

  const tier = profile?.quota_tier || 'free'

  // Get quota limits for this tier + feature
  const { data: limit } = await supabase
    .from('quota_limits')
    .select('daily_limit, monthly_limit')
    .eq('tier', tier)
    .eq('feature', feature)
    .maybeSingle()

  const dailyLimit = limit?.daily_limit || ANON_DAILY_LIMIT
  const monthlyLimit = limit?.monthly_limit || ANON_MONTHLY_LIMIT

  const now = new Date()
  const startOfDay = new Date(now)
  startOfDay.setUTCHours(0, 0, 0, 0)
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

  const [daily, monthly] = await Promise.all([
    supabase
      .from('usage_logs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', resolvedId)
      .eq('feature', feature)
      .gte('created_at', startOfDay.toISOString()),
    supabase
      .from('usage_logs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', resolvedId)
      .eq('feature', feature)
      .gte('created_at', startOfMonth.toISOString()),
  ])

  const used = daily.count || 0
  const usedThisMonth = monthly.count || 0
  const remaining = Math.max(0, dailyLimit - used)
  // The monthly ceiling was documented but never enforced.
  const isExceeded = used >= dailyLimit || usedThisMonth >= monthlyLimit

  return {
    allowed: !isExceeded,
    status: { feature, used, dailyLimit, monthlyLimit, remaining, isExceeded }
  }
}

/**
 * Record one successful AI call.
 *
 * Quota enforcement for anonymous callers already happened in checkQuota, so
 * there is nothing to persist for them: the old code inserted the literal
 * string "anon:chat" into a UUID column, which always failed. Authenticated
 * usage is written with the caller's real id and any error is surfaced —
 * a silent failure here means quotas can never be enforced.
 */
export async function logUsage(
  feature: string,
  provider: string,
  model: string,
  tokensUsed: number = 0,
  userId?: string
): Promise<void> {
  let supabase
  try {
    supabase = await createClient()
  } catch {
    return
  }

  // Always trust the session over a caller-supplied id: a route that forwarded
  // a body `userId` could otherwise attribute usage to another account (or hide
  // its own usage). `userId` is only used when there is no session at all.
  let sessionUserId: string | undefined
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    sessionUserId = user?.id
  } catch {
    /* ignore — treat as anonymous */
  }

  const resolvedId = sessionUserId ?? userId
  if (!resolvedId) return // anonymous usage is enforced in-memory in checkQuota

  const { error } = await supabase.from('usage_logs').insert({
    user_id: resolvedId,
    feature,
    provider,
    model,
    tokens_used: tokensUsed
  })

  if (error) {
    console.error('[quota] usage_logs insert failed:', error.message)
  }
}
