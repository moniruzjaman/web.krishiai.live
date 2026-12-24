/**
 * Quota-Aware AI Client — Vercel + Supabase Architecture
 *
 * Provider waterfall: Gemini → OpenRouter → Groq → KrishiGateway (chat only) → Offline fallback
 * Each call checks Supabase quota before proceeding.
 * Free platform — no user charges, just soft limits.
 *
 * KrishiGateway is the shared api.krishiai.live Cloudflare Worker (see the
 * krishi-ai-gateway repo) — its own free-model chain, kept as a last resort
 * before offline text, scoped to 'chat' only (see callKrishiGateway below).
 */

import {
  AI_REQUEST_TIMEOUT_MS,
  GEMINI_MODEL,
  GROQ_MODEL,
  OPENROUTER_CHAT_MODEL,
  timeoutSignal,
} from './ai-models'

export interface AIMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Canonical provider keys — used for telemetry, routing and dashboard health. */
export type ProviderKey = 'gemini' | 'openrouter' | 'groq' | 'gateway'

export interface AICallOptions {
  temperature?: number
  maxTokens?: number
  feature: string // 'chat' | 'diagnose' | 'soil_analysis' | 'crop_database' | 'news_bulletin'
  userId?: string
  /**
   * Restrict which providers may be attempted, in order. Lets the orchestrator
   * (src/lib/openrouter.ts) actually honour its task→provider routing instead
   * of always running the same fixed waterfall.
   */
  providers?: ProviderKey[]
}

/**
 * Wraps a Bengali system prompt with a structured-output discipline: bracketed
 * section headers, no greetings/filler, and an explicit standards citation.
 * Ported from an earlier prototype's prompt pattern — produces more
 * consistent, official-sounding output than free-form prompting, which
 * matters when farmers are treating the answer as authoritative guidance.
 *
 * Opt-in per route (not applied globally) — routes with an already-tuned
 * prompt (e.g. the CABI-based diagnose prompt) should keep their own format
 * rather than being forced into this generic template.
 */
export function withStructuredOutputDiscipline(
  basePrompt: string,
  options: { standard?: string; headers?: string[] } = {}
): string {
  const standard = options.standard ?? 'BARI/BRRI/BARC/SRDI/DAE সর্বশেষ গাইডলাইন';
  const headers = options.headers ?? ['শনাক্তকরণ', 'প্রতিকার', 'পরামর্শ'];
  const headerList = headers.map((h) => `[${h}]`).join(', ');

  return `${basePrompt}

আউটপুট নিয়ম (কঠোরভাবে মেনে চলবে):
- কোনো ভূমিকা বা শুভেচ্ছাবাক্য দিয়ে শুরু করবে না (NO GREETINGS)
- নিচের বর্গবন্ধনী শিরোনামগুলো ব্যবহার করে উত্তর গঠন করবে: ${headerList}
- মান হিসেবে উল্লেখ করবে: ${standard}
- ভাষা: শুধুমাত্র বাংলা`;
}

export interface AIResponse {
  text: string
  /** Human-facing badge text, e.g. "Gemini". */
  provider: string
  /** Canonical provider key for telemetry/routing ("offline" | "quota-exceeded" possible). */
  providerKey: ProviderKey | 'offline' | 'quota-exceeded'
  model: string
  tokensUsed: number
  quotaRemaining: number
}

// ── Provider implementations ─────────────────────────────────────────────────

async function callGemini(messages: AIMessage[], options: AICallOptions): Promise<AIResponse | null> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null

  try {
    const systemMsg = messages.find(m => m.role === 'system')
    const userMsgs = messages.filter(m => m.role !== 'system')
    
    const contents = userMsgs.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }))

    // Key goes in the x-goog-api-key header — URL query strings leak into
    // access logs, proxies and error messages.
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        // Abortable: without this a hung provider burned the whole route budget.
        signal: timeoutSignal(AI_REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          contents,
          systemInstruction: systemMsg ? { parts: [{ text: systemMsg.content }] } : undefined,
          generationConfig: {
            temperature: options.temperature ?? 0.7,
            maxOutputTokens: options.maxTokens ?? 1024,
          }
        })
      }
    )

    if (!res.ok) {
      console.warn('[ai] Gemini failed:', res.status)
      return null
    }

    const data = await res.json()
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    
    if (!text) return null

    return {
      text,
      provider: 'Gemini',
      providerKey: 'gemini',
      model: GEMINI_MODEL,
      tokensUsed: data?.usageMetadata?.totalTokenCount || 0,
      quotaRemaining: 0 // filled by caller
    }
  } catch (e) {
    console.warn('[ai] Gemini error:', e)
    return null
  }
}

async function callOpenRouter(messages: AIMessage[], options: AICallOptions): Promise<AIResponse | null> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return null

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://web.krishiai.live',
        'X-Title': 'KrishiAI'
      },
      signal: timeoutSignal(AI_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model: OPENROUTER_CHAT_MODEL,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1024
      })
    })

    if (!res.ok) {
      console.warn('[ai] OpenRouter failed:', res.status)
      return null
    }

    const data = await res.json()
    const text = data?.choices?.[0]?.message?.content || ''
    
    if (!text) return null

    return {
      text,
      provider: 'OpenRouter',
      providerKey: 'openrouter',
      model: OPENROUTER_CHAT_MODEL,
      tokensUsed: data?.usage?.total_tokens || 0,
      quotaRemaining: 0
    }
  } catch (e) {
    console.warn('[ai] OpenRouter error:', e)
    return null
  }
}

async function callGroq(messages: AIMessage[], options: AICallOptions): Promise<AIResponse | null> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) return null

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: timeoutSignal(AI_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1024
      })
    })

    if (!res.ok) {
      console.warn('[ai] Groq failed:', res.status)
      return null
    }

    const data = await res.json()
    const text = data?.choices?.[0]?.message?.content || ''
    
    if (!text) return null

    return {
      text,
      provider: 'Groq',
      providerKey: 'groq',
      model: GROQ_MODEL,
      tokensUsed: data?.usage?.total_tokens || 0,
      quotaRemaining: 0
    }
  } catch (e) {
    console.warn('[ai] Groq error:', e)
    return null
  }
}

/**
 * Bonus free-tier fallback via the shared KrishiAI Cloudflare gateway
 * (api.krishiai.live). Only wired in for the generic 'chat' feature —
 * the gateway has its own fixed system prompt, so it can't reproduce
 * this app's per-feature structured-output discipline (diagnose,
 * soil_analysis, etc.), and using it there would silently degrade
 * output format. For plain chat it's a reasonable last resort before
 * falling all the way to canned offline text.
 */
async function callKrishiGateway(messages: AIMessage[], options: AICallOptions): Promise<AIResponse | null> {
  if (options.feature !== 'chat') return null

  const token = process.env.KRISHI_GATEWAY_TOKEN
  if (!token) return null

  const userMessage = [...messages].reverse().find(m => m.role === 'user')?.content
  if (!userMessage) return null

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 8000)

    const res = await fetch('https://api.krishiai.live/v1/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Krishi-Token': token
      },
      body: JSON.stringify({ message: userMessage, language: 'bn' }),
      signal: controller.signal
    }).finally(() => clearTimeout(timeoutId))

    if (!res.ok) {
      console.warn('[ai] KrishiGateway failed:', res.status)
      return null
    }

    const data = await res.json()
    const text = data?.reply || ''
    if (!text) return null

    return {
      text,
      provider: 'KrishiGateway',
      providerKey: 'gateway',
      model: `gateway:${data?.model ?? 'unknown'}`,
      tokensUsed: 0,
      quotaRemaining: 0
    }
  } catch (e) {
    console.warn('[ai] KrishiGateway error:', e)
    return null
  }
}

// ── Main AI Call with Quota + Fallback ───────────────────────────────────────

const PROVIDER_IMPLS: Record<ProviderKey, (m: AIMessage[], o: AICallOptions) => Promise<AIResponse | null>> = {
  gemini: callGemini,
  openrouter: callOpenRouter,
  groq: callGroq,
  gateway: callKrishiGateway,
}

/** Default waterfall: Gemini → OpenRouter → Groq → KrishiGateway (chat only). */
function defaultChain(feature: string): ProviderKey[] {
  return feature === 'chat'
    ? ['gemini', 'openrouter', 'groq', 'gateway']
    : ['gemini', 'openrouter', 'groq']
}

export async function callAI(
  messages: AIMessage[],
  options: AICallOptions
): Promise<AIResponse> {
  // Check quota — wrap in try/catch to prevent Supabase errors from crashing
  let quotaResult: { allowed: boolean; status: { used: number; dailyLimit: number; monthlyLimit: number; remaining: number; isExceeded: boolean } } = {
    allowed: true,
    status: { used: 0, dailyLimit: 10, monthlyLimit: 100, remaining: 10, isExceeded: false },
  }
  try {
    const { checkQuota } = await import('./supabase/quota')
    quotaResult = await checkQuota(options.feature, options.userId)

    if (!quotaResult.allowed) {
      return {
        text: `আপনার দৈনিক কোটা শেষ হয়ে গেছে (${quotaResult.status.used}/${quotaResult.status.dailyLimit})। আগামীকাল আবার চেষ্টা করুন।`,
        provider: 'quota-exceeded',
        providerKey: 'quota-exceeded',
        model: 'none',
        tokensUsed: 0,
        quotaRemaining: 0
      }
    }
  } catch (e) {
    console.warn('[ai] Quota check failed, allowing request:', e)
  }

  // Honour the caller's routing (orchestrator) but never attempt an unknown key.
  const requested = options.providers?.filter((key) => key in PROVIDER_IMPLS)
  const chain = requested && requested.length > 0 ? requested : defaultChain(options.feature)

  for (const key of chain) {
    const result = await PROVIDER_IMPLS[key](messages, options)
    if (result) {
      // Log successful usage — best effort, errors are reported by logUsage itself.
      try {
        const { logUsage } = await import('./supabase/quota')
        await logUsage(options.feature, result.provider, result.model, result.tokensUsed, options.userId)
      } catch { /* ignore quota logging errors */ }
      result.quotaRemaining = Math.max(0, quotaResult.status.remaining - 1)
      return result
    }
  }

  // All providers failed — offline fallback
  return {
    text: getOfflineFallback(options.feature, messages),
    provider: 'offline',
    providerKey: 'offline',
    model: 'none',
    tokensUsed: 0,
    quotaRemaining: quotaResult.status.remaining
  }
}

// ── Convenience wrappers ─────────────────────────────────────────────────────

export async function aiChat(
  systemPrompt: string,
  userMessage: string,
  options: Partial<AICallOptions> = {}
): Promise<AIResponse> {
  return callAI(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage }
    ],
    { feature: 'chat', temperature: 0.7, maxTokens: 1024, ...options }
  )
}

export async function aiChatFull(
  messages: AIMessage[],
  options: Partial<AICallOptions> = {}
): Promise<AIResponse> {
  return callAI(messages, { feature: 'chat', temperature: 0.7, maxTokens: 1024, ...options })
}

// ── Offline Fallback ─────────────────────────────────────────────────────────

function getOfflineFallback(feature: string, messages: AIMessage[]): string {
  const _userMsg = messages.find(m => m.role === 'user')?.content || ''
  
  switch (feature) {
    case 'chat':
      return 'দুঃখিত, AI সহকারী এখন উপলব্ধ নয়। কিছুক্ষণ পর আবার চেষ্টা করুন। জরুরি প্রয়োজনে আপনার নিকটস্থ কৃষি সম্প্রসারণ অফিসে যোগাযোগ করুন।'
    case 'diagnose':
      return 'রোগ নির্ণয় সেবা সাময়িকভাবে অনুপলব্ধ। দয়া করে আপনার এলাকার কৃষি অফিসারের সাথে পরামর্শ করুন অথবা কিছুক্ষণ পর আবার চেষ্টা করুন।'
    case 'soil_analysis':
      return 'মাটি বিশ্লেষণ সেবা সাময়িকভাবে অনুপলব্ধ। আপনার নিকটস্থ মাটি পরীক্ষা কেন্দ্রে যোগাযোগ করুন।'
    case 'crop_database':
      return 'ফসল তথ্য সেবা সাময়িকভাবে অনুপলব্ধ। কিছুক্ষণ পর আবার চেষ্টা করুন।'
    case 'news_bulletin':
      return 'কৃষি বার্তা সেবা সাময়িকভাবে অনুপলব্ধ।'
    default:
      return 'সেবা সাময়িকভাবে অনুপলব্ধ। কিছুক্ষণ পর আবার চেষ্টা করুন।'
  }
}
