# Free-tier vision ladder (crop-disease analyzer)

`/api/diagnose` answers photo questions with **only free provider quota**. The
hard part is not picking a model — it is spending a small, shared allowance in a
planned order, still having somewhere to go when the strong tiers run dry, and
doing that while the free model *lists* keep changing under us.

Implementation:

| File | Role |
|---|---|
| `src/lib/ai/vision.ts` | rung order, adapters, `applyModelCatalog()` |
| `src/lib/ai/model-catalog.ts` | runtime discovery of each provider's free models |
| `src/lib/ai/free-only.ts` | the guard that keeps paid models out |
| `src/lib/ai/provider-budget.ts` | request ledger (RPM/RPD/cooldown) |
| `src/lib/hybrid-analysis.ts` | first opinion → second opinion → tiebreak |
| `src/app/api/ai/catalog/route.ts` | `GET /api/ai/catalog` operator/cron view |

## The ladder, privacy-first then capacity

`quality` is a single score that encodes the *final* order; the ladder is that
score sorted descending, filtered by the free-only guard. Two goals drive it:

1. **Privacy first.** The three providers that contractually do not train on API
   inputs — **OVHcloud, Groq, Z.ai** — answer before the big free pools
   (Gemini, OpenRouter, Cloudflare), whose free tiers reserve the right to use
   content for product improvement. Farmer photos and field notes leave the
   server, so the safest rung that can answer should answer first.
2. **Then capacity.** Within that constraint, the strongest model goes first and
   the huge-but-weaker pools absorb the overflow.

| # | Rung id | Provider | Model (env override) | Image | Privacy | Free budget kept |
|---|---|---|---|---|---|---|
| 1 | `ovh-qwen-vl` | **OVHcloud (no key)** | `qwen-3-5-397b` (`OVH_VISION_MODEL`) | yes | EU, data not stored/shared | 2 req/min/IP · 120 req/day |
| 2 | `groq-qwen-vl` | **Groq** | `qwen/qwen3.8-27b` (`GROQ_VISION_MODEL`) | yes | no training on inputs | 8 req/min · 80 req/day (shared with text) |
| 3 | `ovh-vl-2` | OVHcloud (no key) | `qwen-2-5-vl-72b-instruct` (`OVH_VISION_FALLBACK_MODEL`) — separate per-model quota | yes | EU, data not stored/shared | 2 req/min/IP · 120 req/day |
| 4 | `zai-glm-vision` | **Z.ai** | `glm-4.6v-flash` (`ZAI_VISION_MODEL`) | yes | no training on API content | 3 req/min · 60 req/day |
| 5 | `gemini-flash` | Google Gemini | `gemini-3.5-flash` (`GEMINI_VISION_MODEL`) | yes | free tier may train on data | 4 req/min · 16 req/day |
| 6 | `openrouter-nemotron-vl` | OpenRouter `:free` | `nvidia/nemotron-3.5-super-vl:free` | yes | free tier may train on data | 15 req/min · 40 req/day **shared** |
| 7 | `gemini-flash-lite` | Google Gemini | `gemini-3.5-flash-lite` (`GEMINI_VISION_BULK_MODEL`) | yes | free tier may train on data | 12 req/min · 450 req/day |
| 8 | `openrouter-free-vl-2…n` | OpenRouter `:free` | `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free`, then whatever discovery finds | yes | free tier may train on data | same OpenRouter pool |
| 9 | `groq-gpt-oss` | Groq | `openai/gpt-oss-20b` (`GROQ_MODEL`) | **no** | no training on inputs | shared with rung 2 |
| 10 | `cloudflare-llama-vision` | Cloudflare Workers AI | `@cf/meta/llama-3.2-11b-vision-instruct` | yes | free pool, no training commitment | 6 req/min · 55 req/day |

Rung ids for OpenRouter/OVH/Cloudflare/Z.ai beyond the first are positional
(`openrouter-free-vl-2`, `ovh-vl-2`, …) because discovery can change how many
there are; `trail` entries and `GET /api/dashboard/status` therefore report the
**model** next to the rung id.

All rungs also share **one global ceiling of 800 provider calls/day**
(`AI_GLOBAL_FREE_RPD`), so a bug, retry storm or traffic spike cannot multiply
spend. Cost and terms analysis: `docs/FREE-TIER-RISK.md`.

### Why this order and not raw quality

- **OVHcloud** runs big vision models **without an API key** (anonymous
  2 RPM/IP/model), keeps data in the EU and does not store or share it. It is
  also the only rung that works on a fresh deployment with zero secrets, which
  makes "works out of the box" and "most private" the same rung.
- **Groq's Qwen3.8-27B** is the free plan's only multimodal model (preview) and
  explicitly does not train on API inputs. It shares Groq's org budget with the
  text tiebreaker, hence the moderate RPD.
- The **second OVH model** is a separate quota (OVH limits per model per IP), so
  it is ranked with the other no-training rungs — it roughly doubles the keyless
  capacity before any training-prone pool is touched.
- **Z.ai GLM-4.6V-Flash** is priced Free, hosted in Singapore, and does not train
  on API content. Limits are unpublished, so its local budget is small.
- **Gemini Flash** is the strongest multimodal reasoning available for free, but
  its free tier may use content to improve products *and* only allows ~20
  requests/day. It is rung 5: private rungs get first refusal, Gemini gets the
  cases they cannot answer.
- **OpenRouter `:free` + Gemma** share one pool; the extra rungs are
  *interchangeable attempts inside that same pool*, kept because the free list
  rotates (Qwen-VL, Llama 3.3 and Gemma 3 all left it during 2026).
- **Gemini Flash-Lite** is the workhorse (~25× Flash's daily request allowance);
  once the top tiers are spent, nearly all traffic lands here.
- **Cloudflare Workers AI** is the weakest vision model but has an independent
  free pool (10,000 neurons/day ≈ 55 image analyses) that keeps the analyzer
  answering on a day every other quota is gone.

**Free-only guard:** every rung's model ID is checked by
`src/lib/ai/free-only.ts` before it can be called — an OpenRouter model without
`:free`, a Gemini Pro/Imagen/Veo, or a Cloudflare frontier model is refused (and
logged) instead of being billed. Discovery output passes through the same guard,
so **auto-discovery can never introduce a paid model**. `AI_ALLOW_PAID=true`
disables the guard once you deliberately move to a paid plan.

Local budgets are set **below** the published caps on purpose — see
"Limitations".

## Automatic model discovery (policy churn)

Free model lists change without notice. Instead of hardcoding them forever,
`src/lib/ai/model-catalog.ts` asks each provider what it currently offers and the
ladder adapts:

| Provider | What is discovered | How |
|---|---|---|
| OpenRouter | **Full free-vision discovery** — every model with `$0` prompt **and** `$0` completion pricing, image input modality, and the `:free` suffix; ranked by family (nemotron-super-vl → qwen-vl → nemotron-omni → gemma) then context size then recency | public `GET /api/v1/models` (no key) |
| Gemini | which of our curated free IDs still exist | `GET /v1beta/models` |
| Groq | which of our curated free IDs still exist | `GET /openai/v1/models` |
| Cloudflare | which of our curated free IDs still exist | `GET /accounts/:id/ai/models/search` |
| Z.ai | which of our curated free IDs still exist | `GET /paas/v4/models` |
| OVHcloud | which of our curated vision IDs still exist (anonymous works) | `GET /v1/models` |

Semantics:

- **`source: catalog`** — the provider answered and the surviving IDs are used.
- **`source: merged`** — OpenRouter: curated favourites that still exist are kept
  in front, discovered models follow.
- **`source: curated`** — anything went wrong (no key, timeout, non-200); the
  shipped defaults are used **unchanged**, so a failed refresh can never empty
  the ladder or change its order.
- Non-OpenRouter providers only get an *existence check*: their APIs expose no
  price, so "is it free" stays a curated judgement (`free-only.ts` still
  enforces it) and a vanished model is simply dropped.
- "Per IP" is handled by the providers themselves: OVHcloud's anonymous quota is
  per IP, and each serverless instance keeps its own ledger, so different IPs
  naturally get different slices of the same free pools. No account rotation or
  key juggling is attempted — that is what gets free accounts banned.

Refresh policy:

- 6-hour TTL, in-flight dedupe, 3 s timeout per provider, never throws.
- Fire-and-forget on the first `/api/diagnose` request
  (`ensureVisionLadderFresh()` in `src/lib/hybrid-analysis.ts`) — no farmer ever
  waits on a catalog call.
- Forcible / cron-able via `GET /api/ai/catalog?force=1`; inspect the result
  (per-provider models, source, note, resulting ladder) with the same endpoint.

## How a request spends quota

```
offline CABI engine (free, instant)
   └─ confidence ≥ 70%?  → answer, 0 provider calls
   └─ otherwise:
        1. best rung with quota left              (1 call)
        2. answer confident (JSON + ≥70%)?        → stop. total: 1 call
        3. second opinion from a *different* provider family  (1 call)
        4. ≥80% agreement?                        → merge. total: 2 calls
        5. otherwise → Groq text tiebreaker       (1 call)
```

Two changes matter for capacity:

- **No more always-parallel pair.** The old engine asked Gemini *and* Qwen-VL on
  every request, so a 20-requests/day Gemini allowance covered 10 farmers. Now a
  confident first answer stops after one call.
- **Second opinions come from another provider family.** Two Gemini tiers agree
  with each other even when both are wrong; agreement across families is
  evidence, within a family it is not.

Worst case is still bounded: 5.5 s + 5.5 s + 2.5 s of provider time inside
`maxDuration = 20`.

## Ledger behaviour

`claimBudget()` is called immediately before every outbound provider call
(analyzer, chat and copilot all share the same ledger, because they share the
same free project quotas). It enforces:

- **per-minute** rolling window,
- **per-day** allowance, reset at 00:00 UTC,
- **cooldown** after a 429: `Retry-After` if the provider sent one, one minute by
  default, capped at 15 minutes,
- **write-off for the rest of the day** when the 429 names the *daily* quota
  (`PerDay` for Gemini, `free-models-per-day` for OpenRouter, "per day"/"daily"
  for Groq).

A request that never reached the provider (missing key, our own abort) is
refunded; a request the provider rejected still counts, because most providers
count failed attempts too.

Operator views:

- `GET /api/dashboard/status` → `vision.ladder` (order, models, which rungs are
  configured) and `vision.budgets` (used/remaining per provider, cooldowns).
- `GET /api/ai/catalog` → `providers[]`, `ladder[]`, `policy`. Requires an
  operator session or `Authorization: Bearer $CRON_SECRET`.
- `POST /api/diagnose` → `vision` block with the rungs that answered and a `trail`
  such as `["ovh-qwen-vl:ok", "groq-qwen-vl:rpd"]`.

## Tuning

Everything is an env var — no code change needed:

```bash
# model choice per rung
OVH_VISION_MODEL=qwen-3-5-397b
OVH_VISION_FALLBACK_MODEL=qwen-2-5-vl-72b-instruct
GROQ_VISION_MODEL=qwen/qwen3.8-27b
ZAI_VISION_MODEL=glm-4.6v-flash
GEMINI_VISION_MODEL=gemini-3.5-flash
GEMINI_VISION_BULK_MODEL=gemini-3.5-flash-lite
OPENROUTER_FREE_VISION_MODELS=nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free
CLOUDFLARE_VISION_MODEL=@cf/meta/llama-3.2-11b-vision-instruct

# enable the keyed rungs
GEMINI_API_KEY=  OPENROUTER_API_KEY=  GROQ_API_KEY=  ZAI_API_KEY=
CF_ACCOUNT_ID=   CF_API_TOKEN=
# OVHcloud needs no key for the anonymous 2 RPM/IP allowance

# budgets (raise these if you bought credits / upgraded a plan)
OVH_FREE_RPM=2   OVH_FREE_RPD=120
GROQ_FREE_RPM=8  GROQ_FREE_RPD=80
ZAI_FREE_RPM=3   ZAI_FREE_RPD=60
GEMINI_FREE_RPM=4        GEMINI_FREE_RPD=16
GEMINI_BULK_FREE_RPM=12  GEMINI_BULK_FREE_RPD=450
OPENROUTER_FREE_RPM=15   OPENROUTER_FREE_RPD=40
CLOUDFLARE_VISION_RPM=6  CLOUDFLARE_VISION_RPD=55

# periodic catalog refresh from cron / GitHub Actions
CRON_SECRET=<random-string>
```

`curl -H "Authorization: Bearer $CRON_SECRET" "https://<host>/api/ai/catalog?force=1"`
once a day is enough to keep the ladder current; the 6-hour TTL already covers
requests that come in without cron.

Bought $10 of OpenRouter credits? The `:free` cap rises 50 → 1,000/day, so set
`OPENROUTER_FREE_RPD=900`. Bought Gemini billing? Raise `GEMINI_FREE_RPD`.

To add a provider: append a `VisionTier` in `buildVisionCandidates()` with its
`quality` score, `budgetKey`, `requires` (env vars) and a `call()` adapter that
throws `VisionProviderError` for 429s so the ledger can back off. Add a
`*Catalog()` function in `model-catalog.ts` if its API can list models. Nothing
else needs to change.

## Limitations (read before relying on this)

- **The ledger is in-memory, per serverless instance.** Several warm instances
  each believe they have a full allowance, so real usage can exceed the local
  budget. That is why local budgets sit below published caps, and why provider
  429s are always fed back into the ledger. Moving the ledger to Supabase/Turso
  would make it exact — at the cost of a network round-trip per request.
- **Limits are per project/organisation/IP, not per user or per key.** Extra API
  keys in the same project buy nothing, and rotating keys or accounts to get more
  free quota is exactly what gets free accounts banned — the ladder does not do
  it.
- **Discovery knows prices for OpenRouter only.** Everywhere else it can only
  learn which IDs exist; whether a model is free still comes from the curated
  lists plus `free-only.ts`.
- **Free tiers change without notice.** That is why discovery exists: if a rung
  starts failing, the next refresh replaces or drops it. Until the next refresh,
  override the env var and adjust its budget.
- **Privacy is a ranking, not a guarantee.** Rungs 1–3 do not train on API inputs,
  but data still leaves your server. Rungs 4–7 may be used for training. Document
  that in the app's privacy notice; if you need the strong guarantee, set the
  budgets of the training-prone providers to `0` and keep rungs 1–3 plus
  Cloudflare.
- **No vision tier at all available?** The analyzer still answers: the offline
  CABI engine result is returned with `needs_ai_review: true`, and the `vision`
  trail explains which rungs were skipped and why.
