# Data Sources — External APIs, Keys, and Fallbacks

## Primary Data Sources (No API Key Required)

| Source | URL | Used By | Fallback |
|--------|-----|---------|----------|
| Open-Meteo | `api.open-meteo.com/v1/forecast` | `/api/weather`, `/api/smart-decision`, WeatherWidget | Seasonal fallback data by month |
| Nominatim | `nominatim.openstreetmap.org/reverse` | LocationContext | Dhaka (23.685, 90.356) |
| OpenStreetMap | `tile.openstreetmap.org` | MapWidget, InteractiveMap | None (CDN) |
| Esri Satellite | `server.arcgisonline.com/ArcGIS/rest/services` | InteractiveMap satellite layer | OSM street layer |
| BD newspapers (HTML/XML) | Prothom Alo, Daily Star, TBS, FE, bdnews24 | `/api/news` | Seasonal advisories |
| DAM Live | `market.dam.gov.bd/api/commodity-price` | `/api/market` | DAM reference + seasonal simulation |
| .gov.bd RSS | DAE/BRRI/BARI/BADC/MoA/BMD feeds | `/api/news` | Curated seasonal advisories |
| FAO/IRRI/IFPRI RSS | Various international feeds | `/api/news` intlHeadlines | Curated seasonal |
| CORS Proxies | allorigins.win, corsproxy.io | `/api/news`, `/api/market` — origin fetched first, proxy only as fallback | Direct fetch |

## AI Providers (all free tiers)

Everything runs on free plans; the order is chosen to spend the scarce strong
quota first. Source of truth: `src/lib/ai-models.ts` (models + budgets),
`src/lib/ai/vision.ts` (ladder), `docs/VISION-LADDER.md` (rationale + limits).

### Crop-disease vision ladder (`/api/diagnose`, best → good)

| # | Provider | Model | Kept free budget | Notes |
|---|----------|-------|------------------|-------|
| 1 | Gemini | `gemini-3.5-flash` | 4/min · 16/day | strongest vision + reasoning |
| 2 | OpenRouter `:free` | `nvidia/nemotron-3.5-super-vl:free` | 15/min · 40/day (shared) | 120B VL MoE |
| 3 | Gemini | `gemini-3.5-flash-lite` | 12/min · 450/day | workhorse |
| 4-5 | OpenRouter `:free` | `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free` | same OpenRouter pool | survive free-list rotation |
| 6 | Groq | `openai/gpt-oss-20b` | 8/min · 80/day | text only (skipped with a photo) |
| 7 | Cloudflare Workers AI | `@cf/meta/llama-3.2-11b-vision-instruct` | 6/min · 55/day | weakest vision, independent pool |

Below that: the offline CABI engine (`src/lib/cabi/`), which needs no provider at
all and is what a farmer still gets when every free quota is gone.

### Text waterfall (`/api/chat`, `/api/copilot`, `/api/ai-client`)

```
Gemini (GEMINI_MODEL) → OpenRouter :free text → Groq gpt-oss → KrishiGateway (chat only) → offline text
```

Every outbound call first claims from the shared free-quota ledger
(`src/lib/ai/provider-budget.ts`): per-minute window, per-day allowance, cooldown
after a 429, write-off for the day when the 429 names the daily cap. Chat and the
analyzer share the same ledger because they share the same project quotas.

## Simulated Data (No External API)

| Feature | Source File | Method |
|---------|------------|--------|
| NDVI values | `NDVIMap.tsx` | Deterministic seasonal: month + lat/lng → NDVI 0.2-0.85 |
| Crop prices | `cropPriceService.ts` | DAM baseline + seasonal multiplier + daily jitter (hash) |
| Market widget | `MarketWidget.tsx` + `/api/market` | DAM live attempt → CORS proxy → simulated |
| Agri indices | `/api/weather` | Estimated from temp/humidity/rain (soil moisture, ET0, GDD, leaf wetness) |

## Environment Variables

| Variable | Purpose | Required |
|----------|---------|----------|
| `CF_ACCOUNT_ID` | Cloudflare Workers AI account ID | Yes (for CF AI) |
| `CF_API_TOKEN` | Cloudflare Workers AI API token | Yes (for CF AI) |
| `GEMINI_API_KEY` | Gemini rungs 1 + 3 (vision + text) | No |
| `GROQ_API_KEY` | Groq rung 6 + tiebreaker (text only) | No |
| `OPENROUTER_API_KEY` | OpenRouter rungs 2/4/5 (vision) + text | No |
| `GEMINI_VISION_MODEL` / `GEMINI_VISION_BULK_MODEL` | rung 1 / rung 3 model override | No |
| `OPENROUTER_FREE_VISION_MODELS` | comma-separated rungs 2/4/5 | No |
| `*_FREE_RPM` / `*_FREE_RPD` | free-quota budgets per provider | No |
| `DATABASE_URL` | SQLite path (unused in prod) | No |

## Caching Layers

1. **In-memory (per serverless instance)**: Each API route maintains its own `Map` with TTL
2. **Vercel CDN**: Static assets immutable, API routes use `s-maxage` headers
3. **Cloudflare KV** (gateway): Route-specific TTL, falls back to per-isolate memory
4. **Browser**: Standard HTTP caching via Cache-Control headers
5. **Nominatim**: Geocode results cached in localStorage (24h TTL)
