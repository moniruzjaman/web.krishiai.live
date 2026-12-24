# Free-tier vision ladder (crop-disease analyzer)

`/api/diagnose` answers photo questions with **only free provider quota**. The
hard part is not picking a model — it is spending a small, shared allowance in a
planned order and still having somewhere to go when the strong tiers run dry.

Implementation: `src/lib/ai/vision.ts` (order + adapters),
`src/lib/ai/provider-budget.ts` (request ledger),
`src/lib/hybrid-analysis.ts` (first opinion → second opinion → tiebreak).

## The ladder, best → good

| # | Rung id | Provider | Model (env override) | Reads images | Free budget kept |
|---|---|---|---|---|---|
| 1 | `gemini-flash` | Google Gemini | `gemini-3.5-flash` (`GEMINI_VISION_MODEL`) | yes | 4 req/min · 16 req/day |
| 2 | `openrouter-nemotron-vl` | OpenRouter `:free` | `nvidia/nemotron-3.5-super-vl:free` (`OPENROUTER_FREE_VISION_MODELS`) | yes | 15 req/min · 40 req/day **shared** |
| 3 | `gemini-flash-lite` | Google Gemini | `gemini-3.5-flash-lite` (`GEMINI_VISION_BULK_MODEL`) | yes | 12 req/min · 450 req/day |
| 4 | `openrouter-free-vl-2` | OpenRouter `:free` | `google/gemma-4-31b-it:free` | yes | same OpenRouter pool |
| 5 | `openrouter-free-vl-3` | OpenRouter `:free` | `google/gemma-4-26b-a4b-it:free` | yes | same OpenRouter pool |
| 6 | `groq-gpt-oss` | Groq | `openai/gpt-oss-20b` (`GROQ_MODEL`) | **no** | 8 req/min · 80 req/day |
| 7 | `cloudflare-llama-vision` | Cloudflare Workers AI | `@cf/meta/llama-3.2-11b-vision-instruct` | yes | 6 req/min · 55 req/day |

Ordering rationale:

1. **Gemini Flash** has the strongest multimodal reasoning on a free plan and the
   smallest allowance (~20 requests/day). Spend it on the hardest cases first.
2. **Nemotron 3.5 Super VL** is the best free OpenRouter vision-language model
   (120B MoE, 1M context). OpenRouter's `:free` tiers share one pool, so the
   Gemma rungs below it are *interchangeable attempts inside that same pool* —
   they exist because the free list rotates (Qwen, Llama 3.3 and Gemma 3 all left
   it during 2026) and one dead model should not dead-end the analyzer.
3. **Gemini Flash-Lite** is the workhorse: same vision capability, ~25× the
   daily requests of Flash. Once the two top tiers are spent, nearly all traffic
   lands here.
4. **Groq** is text-only (its free catalogue has no vision models any more) so it
   is skipped whenever a photo is attached, and used for text-only reports or as
   the tiebreaker.
5. **Cloudflare Workers AI** is the weakest vision model but has an independent
   free pool (10,000 neurons/day ≈ 55–60 image analyses), which keeps the
   analyzer answering on a day when every other free quota is gone.

Local budgets are set **below** the published caps on purpose — see
"Limitations".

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

Operator view: `GET /api/dashboard/status` returns `vision.ladder` (order,
models, which rungs are configured) and `vision.budgets` (used/remaining per
provider, cooldowns). `POST /api/diagnose` returns a `vision` block with the
rungs that answered and a `trail` such as
`["gemini-flash:ok", "openrouter-nemotron-vl:rpd"]`.

## Tuning

Everything is an env var — no code change needed:

```bash
# model choice per rung
GEMINI_VISION_MODEL=gemini-3.5-flash
GEMINI_VISION_BULK_MODEL=gemini-3.5-flash-lite
OPENROUTER_FREE_VISION_MODELS=nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free
GROQ_MODEL=openai/gpt-oss-20b
CLOUDFLARE_VISION_MODEL=@cf/meta/llama-3.2-11b-vision-instruct
# enable the Cloudflare rung
CF_ACCOUNT_ID=
CF_API_TOKEN=

# budgets (raise these if you bought credits / upgraded a plan)
GEMINI_FREE_RPM=4        GEMINI_FREE_RPD=16
GEMINI_BULK_FREE_RPM=12  GEMINI_BULK_FREE_RPD=450
OPENROUTER_FREE_RPM=15   OPENROUTER_FREE_RPD=40
GROQ_FREE_RPM=8          GROQ_FREE_RPD=80
CLOUDFLARE_VISION_RPM=6  CLOUDFLARE_VISION_RPD=55
```

Bought $10 of OpenRouter credits? The `:free` cap rises 50 → 1,000/day, so set
`OPENROUTER_FREE_RPD=900`. Bought Gemini billing? Raise `GEMINI_FREE_RPD`.

To add a provider: append a `VisionTier` in `getVisionLadder()` with its
`quality` score, `budgetKey`, `requires` (env vars) and a `call()` adapter that
throws `VisionProviderError` for 429s so the ledger can back off. Nothing else
needs to change.

## Limitations (read before relying on this)

- **The ledger is in-memory, per serverless instance.** Several warm instances
  each believe they have a full allowance, so real usage can exceed the local
  budget. That is why local budgets sit below published caps, and why provider
  429s are always fed back into the ledger. Moving the ledger to Supabase/Turso
  would make it exact — at the cost of a network round-trip per request.
- **Limits are per project/organisation, not per user or per key.** Extra API
  keys in the same project buy nothing.
- **Free tiers change without notice.** Free model *lists* rotate (Groq retired
  its Llama line; OpenRouter's free vision list changed three times in late
  2026). If a rung starts failing, override the env var and adjust its budget.
- **Free-tier data may be used for training.** Google and OpenRouter both reserve
  that right on free plans. Farmer photos and field notes are not private there;
  document that in the app's privacy notice before promoting the analyzer.
- **No vision tier at all available?** The analyzer still answers: the offline
  CABI engine result is returned with `needs_ai_review: true`, and the `vision`
  trail explains which rungs were skipped and why.
