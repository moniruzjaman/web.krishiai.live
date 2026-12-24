# Can Krishiai stay 100% free? (cost & quota risk audit)

Short answers:

1. **No, you are not at risk of a surprise bill from normal use** — every provider
   is called behind a daily request budget (`src/lib/ai/provider-budget.ts`), and
   today's ladder tops out at roughly **800 provider calls per UTC day** in total.
2. **Two things could still cost money**, and neither is traffic:
   someone pointing an env var at a **paid model ID**, or a provider account that
   has **billing enabled** (which silently ends the free tier).
3. **Yes, "free + best possible diagnosis" is achievable.** We were leaving two
   big free pools unused (Groq's free vision model, OVHcloud's keyless endpoints)
   and one ToS-trap provider we must avoid (NVIDIA NIM). All of that is now
   handled in code, not in a wiki.

Everything below was checked against provider docs and published rate-limit
reporting in **December 2026**.

---

## 1. Worst-case cost if billing were enabled anyway

The ledger caps how many calls can leave the app, so even a fully saturated day
cannot run away. Order-of-magnitude worst case per day (all calls landing on the
most expensive tier, ~3k input + 1.5k output tokens each):

| Provider | Kept daily cap | Worst-case price if billing were on | Realistic case |
|---|---|---|---|
| Gemini Flash | 16 | ~$0.05 | **$0** (free tier) |
| Gemini Flash-Lite | 450 | ~$0.75 | **$0** |
| OpenRouter `:free` | 40 | **$0** — `:free` models are $0/token even with credit | **$0** |
| Groq | 80 | free plan returns 429; Dev plan would be ~$0.02 | **$0** |
| Cloudflare Workers AI | 55 | ~$0.03 (≈8k of 10k free neurons) | **$0** |
| OVHcloud (anonymous) | 120 | free, no card on file | **$0** |
| Z.ai GLM-4.6V-Flash | 60 | free | **$0** |
| **Global ceiling** | **800** | **≈ $1–2/day absolute maximum** | **$0** |

That is the real safety property: **cost is bounded by design**, not by luck.
`AI_GLOBAL_FREE_RPD` (default 800) is our own ceiling and can be lowered without
touching any provider.

## 2. The two ways it could still cost money

**(a) A paid model ID in an env var.** OpenRouter models without `:free` bill
per token, and Gemini Pro/Imagen/Veo are not on the free tier.

Enforced in code now — `src/lib/ai/free-only.ts`:

- OpenRouter: model **must** end in `:free`, otherwise the rung is skipped.
- Gemini: `*pro*`, `imagen`, `veo`, `argon` are refused before the request is sent.
- Cloudflare: frontier models excluded from the free neuron pool (GLM-5.x,
  DeepSeek V4, Kimi K2, gpt-oss-120b) are refused.
- Escape hatch: `AI_ALLOW_PAID=true` for when you deliberately upgrade.

This already caught a real bug in this repo: the old `OPENROUTER_CHAT_MODEL`
default was `google/gemini-3.5-flash-preview-05-20`, a **paid preview** — chat
fallback was billing per token (or failing with a negative balance).

**(b) Billing enabled on the account.** Not detectable from code. Check once, then
re-check after any billing change:

| Account | Keep it free | Where |
|---|---|---|
| Google AI Studio / Cloud project | No billing account linked. Limits apply per **project**; extra keys in the same project add nothing | aistudio.google.com/rate-limit |
| OpenRouter | Balance ≥ $0, no top-up needed. `:free` stays $0; buying $10 lifts the daily cap to 1,000 | openrouter.ai/settings/credits |
| Groq | Free plan (no card). Adding a card moves you to Developer tier, which *can* bill | console.groq.com/settings/billing |
| Cloudflare Workers | Workers **Free** plan: over 10k neurons/day fails, it does not bill | dash.cloudflare.com → Workers AI |
| OVHcloud | Use anonymous endpoints, or a Discovery project (no payment method = no keys, anon only) | endpoints.ai.cloud.ovh.net |
| Vercel | Hobby plan; `maxDuration` is 20 s (diagnose) / 30 s (news) | vercel.com → Usage |

## 3. Free providers that are *not* safe for a public app

Traffic-free is not the same as terms-free. These are widely recommended as
"free" and must **not** be wired into the analyzer:

| Provider | Reality (Dec 2026) |
|---|---|
| **GitHub Models** | **Retired 30 July 2026** — playground, catalog and inference API are gone. Any guide recommending it is stale. |
| **NVIDIA NIM** (build.nvidia.com) | Free 40 RPM, but the trial terms forbid production use: *"for internal testing and evaluation purposes, not in production"*, and serving real end users **is** production. Prompts are recorded. Great for experiments, wrong for farmers. |
| **Mistral Experiment plan** | Free (1 RPS, 500k TPM, 1B tokens/month/model) but Mistral says it is *"not meant for production traffic"* and free-plan data may train models. Also phone-verified account. Usable as a personal fallback, not as the platform's engine. |
| **ModelScope API-Inference** | 2,000 calls/day, but the service describes itself as **non-commercial**, and it's China-hosted. |
| **Pollinations / LLM7 / "free router" proxies** | No published service terms, no SLA, prompts pass through unknown third parties. Not acceptable for farmer photos. |

Our ladder therefore uses only providers whose free tier permits business use —
with the caveat in §5 about training data.

## 4. Where the free capacity actually is (and what we just added)

| Provider | Free vision models | Free limits | In ladder? |
|---|---|---|---|
| Google Gemini | `gemini-3.5-flash`, `gemini-3.5-flash-lite` | 5 RPM/20 RPD and 15 RPM/500 RPD (per project) | ✅ rungs 1 & 5 |
| OpenRouter `:free` | `nvidia/nemotron-3.5-super-vl:free`, `qwen/qwen3.8-27b:free`, `google/gemma-4-31b/26b:free`, `nemotron-3-nano-omni:free` | 20 RPM / 50 RPD (1,000 after $10 top-up) | ✅ 3 rungs, shared pool |
| **Groq** | **`qwen/qwen3.8-27b` (vision, preview)** | 10 RPM / 100 RPD org-wide (tightened 14 Dec 2026) | ✅ **new** — was text-only before |
| **OVHcloud AI Endpoints** | **`qwen-3-5-397b`, `qwen-2-5-vl-72b-instruct`, `mistral-small-3-2-24b`** | **2 RPM per IP per model, no key, no published daily cap**, EU-hosted, "data not stored or shared" | ✅ **new** — the biggest free keyword: no signup |
| **Z.ai** | **`glm-4.6v-flash`** | unpublished (1 concurrent reported) | ✅ **new** |
| Cloudflare Workers AI | `@cf/meta/llama-3.2-11b-vision-instruct`, `@cf/qwen/qwen3.8-27b` | 10k neurons/day (≈55 calls) | ✅ last rung |
| NVIDIA NIM | Nemotron VL | 40 RPM | ❌ trial-only ToS |

Capacity before this change: ≈ 641 vision calls/day. After: **≈ 800/day**, with
three *independent* free pools (Google, OpenRouter, OVH/Groq/Z.ai) instead of two,
and one rung that needs **no API key at all** — which means a fresh deployment
still diagnoses photos.

## 5. The privacy trade every free tier makes

Free usage is paid for with data or with hard rate limits:

- **Gemini free tier:** Google uses free-tier content to improve its products.
  (EEA/CH/UK users get paid-tier data terms even on unpaid quota.)
- **OpenRouter `:free`:** only routes to providers that may log prompts; some
  free models exist *only* on logging providers.
- **Groq / Cloudflare / Z.ai:** contractually no training on API inputs.
- **OVHcloud:** "data is not stored or shared during or after model use".

Practical consequence for the analyzer: a farmer's photo may be used to train a
model when it lands on rungs 4–7 (Gemini and OpenRouter). The ladder is therefore
**privacy-first**: OVHcloud → Groq → Z.ai (none of which train on API inputs)
answer before those pools, and Cloudflare — free pool, no training commitment —
is the last resort. The full order is documented in `docs/VISION-LADDER.md`.

Rung order is a *ranking*, not a guarantee: data still leaves the server on
rungs 1–3. If you need the strong guarantee, set `GEMINI_FREE_RPD=0` /
`OPENROUTER_FREE_RPD=0` and keep OVH, Groq, Z.ai and Cloudflare only. Either way,
disclose the trade in the privacy notice before promoting photo diagnosis.

## 6. Making the free quota feel unlimited (best experience for $0)

Order matters more than raw capacity. Already in place:

1. **Offline CABI engine first** — answers ~1s with zero provider calls when it is
   confident (≥70%), which is most text-based cases.
2. **One call when confident** — the second opinion is only requested when the
   first answer lacks JSON or confidence; the old code always paid for two.
3. **Private tiers first, then strong, then bulk** — OVH/Groq/Z.ai (no training
   on API inputs) answer first, Gemini Flash's 20/day goes to what they cannot
   solve, Flash-Lite's 450/day absorbs the volume.
4. **Cross-family second opinions** — agreement between two vendors is evidence;
   agreement between two Gemini tiers is not.
5. **Graceful 429 handling** — a rate-limited provider cools down instead of
   retrying, so one bad minute cannot burn the day.

6. **Automatic catalog discovery** (`src/lib/ai/model-catalog.ts`) — every 6 h
   the ladder learns which free models actually exist right now (OpenRouter:
   full price/modality discovery; the rest: existence checks) instead of trusting
   a hardcoded list, without ever being able to add a paid model.

Next levers, if you want more headroom (not implemented yet):

- **Image-hash cache** — the same leaf photographed twice is one diagnosis. A
  hash of (image bytes + crop + symptoms) keyed LRU/Turso would cut repeat volume
  substantially, since farmers retry.
- **Downscale before upload** — fewer input tokens keeps Gemini inside TPM, and
  makes OVH's 2 MB/10 MB payload limits irrelevant.
- **More OVH models as separate budget lines** — the limit is *per model*, so
  `qwen-3-5-397b` + `qwen-2-5-vl-72b` = 2 RPM each, i.e. double capacity. Both are
  already rungs; a third is a one-line env addition.
- **Regional mirror keys** — Google limits are per project; a second project is
  allowed by the terms, but Google's fair-use expectations make key farming a
  grey area. Not recommended.

## 7. What to monitor (operators)

`GET /api/dashboard/status` (requires `OPERATOR_EMAILS` session) now returns:

- `vision.ladder` — rungs in order, models, whether each is configured,
- `vision.budgets` — used/remaining today, cooldowns, 429 counts per provider,
- `policy.paidModelsAllowed` + `policy.blocked` — anything refused by the
  free-only guard (a non-empty `blocked` list means an env var is misconfigured).

And `POST /api/diagnose` carries `vision.trail`, e.g.
`["gemini-flash:ok", ...]` or `["gemini-flash:rpd","openrouter-nemotron-vl:rpd",…]`
— if every rung reads `rpd` before midday, the ladder needs a bigger free source,
not more retries.
