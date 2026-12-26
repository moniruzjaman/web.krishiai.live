# কৃষি প্রজ্ঞা — বাংলাদেশ কৃষি জ্ঞান ও পরামর্শ প্ল্যাটফর্ম

শিখি, শিখাই, এগিয়ে যাই। বাংলাদেশের কৃষকদের জন্য বিজ্ঞানভিত্তিক কৃষি জ্ঞান ও ব্যবহারিক পরামর্শের বাংলা-প্রথম প্ল্যাটফর্ম — ফসলের রোগ নির্ণয়, আবহাওয়া পরামর্শ, বাজার মূল্য, মাটি বিশ্লেষণ ও ফসল তথ্যভাণ্ডার সবকিছু বিনামূল্যে।

**লাইভ:** [web.krishiai.live](https://web.krishiai.live)

## প্রযুক্তি

- **Next.js 16** (App Router)
- **TypeScript** + **Tailwind CSS 4**
- **npm** — প্যাকেজ ম্যানেজার (`package-lock.json` একমাত্র লকফাইল)
- **Vitest** — ইউনিট টেস্ট
- **shadcn/ui** — নির্বাচিত UI কম্পোনেন্ট
- **Leaflet** — ইন্টারেক্টিভ মানচিত্র (OpenStreetMap + Esri Satellite)
- **Supabase** — Auth, quota management, usage tracking
- **Open-Meteo** — কী-মুক্ত আবহাওয়া API
- **Nominatim** — GPS রিভার্স জিওকোডিং

## AI প্রদানকারী আর্কিটেকচার

সব AI ফ্রি টায়ারে চলে। রোগ নির্ণয়ের জন্য **ভিশন ল্যাডার** — সেরা মডেল আগে,
কম কোটা পড়লে ক্রমান্বয়ে দুর্বল কিন্তু বেশি-কোটা সম্পন্ন স্তরে নামে:

| # | প্রদানকারী | মডেল | ফ্রি কোটা (রক্ষিত) | ভূমিকা |
| - | ----------- | ------ | ------ | ----- |
| ১ | **Gemini Flash** | `gemini-3.5-flash` | ৪/মিনিট · ১৬/দিন | সবচেয়ে শক্তিশালী ভিশন+রিজনিং, সবচেয়ে কম কোটা |
| ২ | **OpenRouter `:free`** | `nemotron-3.5-super-vl:free` | ১৫/মিনিট · ৪০/দিন (শেয়ার্ড) | ১২০B ভিশন-ল্যাঙ্গুয়েজ মডেল |
| ৩ | **OVHcloud (কী ছাড়াই)** | `qwen-3-5-397b` | ২/মিনিট প্রতি IP · ১২০/দিন | সাইনআপ ছাড়াই চলে, ডেটা সংরক্ষণ করে না |
| ৪ | **Groq** | `qwen/qwen3.8-27b` | ৮/মিনিট · ৮০/দিন | Groq-এর একমাত্র ফ্রি ভিশন মডেল |
| ৫ | **Gemini Flash-Lite** | `gemini-3.5-flash-lite` | ১২/মিনিট · ৪৫০/দিন | মূল কর্মী — বেশি কোটা, ভালো ভিশন |
| ৬ | **Z.ai** | `glm-4.6v-flash` | ৩/মিনিট · ৬০/দিন | ফ্রি, ইনপুট ট্রেনিং করে না |
| ৭ | **Cloudflare Workers AI** | `llama-3.2-11b-vision` | ৬/মিনিট · ৫৫/দিন | সবচেয়ে দুর্বল ভিশন, কিন্তু স্বতন্ত্র ফ্রি পুল |

> সব স্তর মিলে **দিনে সর্বোচ্চ ৮০০ প্রোভাইডার কল** (`AI_GLOBAL_FREE_RPD`) — কোনো
> বাগ বা ট্রাফিক স্পাইকই খরচ বাড়াতে পারবে না। খরচ ও শর্তাবলির পূর্ণ বিশ্লেষণ:
> [`docs/FREE-TIER-RISK.md`](docs/FREE-TIER-RISK.md) |

- **ফ্রি-ওনলি গার্ড:** `:free` ছাড়া OpenRouter মডেল, Gemini Pro/Imagen/Veo বা
  Cloudflare-এর ফ্রন্টিয়ার মডেল env দিয়ে বসালেও কল হবে না (`src/lib/ai/free-only.ts`)।

> বিস্তারিত (ক্রম নির্ধারণের কারণ, কোটা লেজার, env ওভাররাইড, সীমাবদ্ধতা):
> [`docs/VISION-LADDER.md`](docs/VISION-LADDER.md)

- প্রতিটি কলের আগে **কোটা লেজার** (`src/lib/ai/provider-budget.ts`) চেক হয়: মিনিট/দিন সীমা,
  ৪২৯-এর পর কুলডাউন বা সেদিনের জন্য বাদ — সবই প্রোভাইডারের নিজের উত্তর থেকে শেখা
- প্রথম উত্তর আত্মবিশ্বাসী হলে **একটাই কল**; না হলে *ভিন্ন পরিবারের* দ্বিতীয় মত → ৮০% মিল হলে
  কনসেনসাস, নাহলে Groq টাইব্রেকার
- কোটা শেষ হলে পরবর্তী স্তরে স্বয়ংক্রিয় সুইচ, সব শেষ হলে **অফলাইন CABI ইঞ্জিন**
- প্রতিটি রেসপন্সে `vision.trail` — কোন স্তর উত্তর দিল, কোনটা কেন বাদ পড়ল
- চ্যাট/কপাইলট-ও একই কোটা লেজার ব্যবহার করে, যাতে চ্যাট নির্ণয়ের শেষ কোটা খেয়ে না ফেলে

> মডেল আইডি ও বাজেট সব `src/lib/ai-models.ts`-এ কেন্দ্রীভূত। কোড না বদলিয়ে
> `GEMINI_VISION_MODEL`, `OPENROUTER_FREE_VISION_MODELS`, `GROQ_MODEL`,
> `*_FREE_RPD` ইত্যাদি env দিয়ে বদলানো যায়।

## মূল ফিচার

| ফিচার | বিবরণ |
| -------- | --------- |
| ফসল রোগ নির্ণয় | CABI Plantwise পদ্ধতিতে AI নির্ণয়, হাইব্রিড-মাল্টিমোডাল কনসেনসাস, বহু-প্রদানকারী জলপ্রপাত |
| মাল্টিমোডাল চ্যাট | ছবি, PDF, ডকুমেন্ট আপলোড করে Gemini 3.5 Flash এ বিশ্লেষণ |
| লাইভ সংবাদ টিকার | হরাইজন্টাল স্ক্রলিং কৃষি সংবাদ — তারিখ, সূত্র ও লাইভ ইন্ডিকেটর সহ |
| লাইভ আবহাওয়া | Open-Meteo ভিত্তিক আবহাওয়া, কৃষি পরামর্শ ও সতর্কতা |
| কৃষি মানচিত্র | ১৫+ প্রতিষ্ঠান, স্যাটেলাইট ভিউ, ব্যবহারকারী লোকেশন |
| বাজার মূল্য | DAM লাইভ মার্কেট ডেটা |
| মৃত্তিকা বিশ্লেষণ | ৩০ AEZ জোন, USDA টেক্সচার শ্রেণিবিন্যাস, Recharts ভিজুয়ালাইজেশন |
| ফসল তথ্যভাণ্ডার | ৭ ক্যাটাগরি, ২০০+ ফসল, AI-চালিত বিস্তারিত তথ্য |
| ফসল ক্যালেন্ডার | ১০ প্রধান ফসলের মৌসুম ক্যালেন্ডার |
| স্মার্ট সিদ্ধান্ত | আবহাওয়া ও বাজার ভিত্তিক ফসল সুপারিশ |
| AI চ্যাট | মাল্টিমোডাল (ছবি/PDF/ডক), প্রদানকারী ব্যাজ, কোটা-সচেতন জলপ্রপাত |
| AI প্রদানকারী ব্যাজ | প্রতিটি AI রেসপন্সে কোন মডেল ব্যবহৃত হয়েছে তা দেখায় |
| দ্বিভাষিক সমর্থন | বাংলা (প্রাথমিক) ও ইংরেজি |
| PWA সমর্থন | ইনস্টলযোগ্য ওয়েব অ্যাপ, অফলাইন ক্যাশে, পুশ নোটিফিকেশন |

## প্রজেক্ট স্ট্রাকচার

```text
src/
├── app/
│   ├── page.tsx              # হোম পেজ (হিরো, নিউজ টিকার, ড্যাশবোর্ড, টুলস)
│   ├── layout.tsx            # রুট লেআউট, OG/Twitter মেটাডেটা, PWA ম্যানিফেস্ট
│   ├── analyzer/             # CABI রোগ নির্ণয় পেজ (৫ ধাপ, ছবি ডাউনস্কেল সহ)
│   ├── chat/                 # মাল্টিমোডাল AI চ্যাট পেজ (ছবি/PDF/ডক আপলোড)
│   ├── dashboard/            # AI ব্যবহার ড্যাশবোর্ড
│   ├── learn/                # কৃষি শিখন কেন্দ্র
│   ├── api/
│   │   ├── diagnose/         # মূল নির্ণয় API (হাইব্রিড মাল্টিমোডাল কনসেনসাস)
│   │   ├── chat/             # মাল্টিমোডাল চ্যাট API (Gemini inline data)
│   │   ├── copilot/          # AI কোপাইলট API
│   │   ├── weather/          # Open-Meteo আবহাওয়া API
│   │   ├── market/           # বাজার মূল্য API
│   │   ├── news/             # কৃষি সংবাদ API (BD পত্রিকা HTML, বুলেটিন, gov, intl)
│   │   ├── soil-analysis/    # AEZ মাটি বিশ্লেষণ API
│   │   ├── crop-database/    # ফসল তথ্য API
│   │   ├── crop-prices/      # ফসল মূল্য API
│   │   ├── smart-decision/   # স্মার্ট সিদ্ধান্ত API
│   │   └── dashboard/        # ড্যাশবোর্ড স্ট্যাটাস ও ব্যবহার API
│   ├── profile/              # প্রোফাইল ও PWA পুশ সেটিংস
│   ├── weather-intelligence/ # KWI ড্যাশবোর্ড
│   └── tools/
│       ├── soil/             # AEZ মাটি বিশ্লেষক
│       ├── crop-library/     # ফসল তথ্যভাণ্ডার
│       ├── crop-calendar/    # ফসল ক্যালেন্ডার
│       ├── satellite/        # স্যাটেলাইট NDVI
│       ├── smart-decision/   # স্মার্ট সিদ্ধান্ত
│       ├── pesticide/        # বালাইনাশক বিশেষজ্ঞ
│       ├── irrigation/       # সেচ ব্যবস্থাপনা
│       ├── plant-health/     # উদ্ভিদ স্বাস্থ্য
│       └── yield/            # ফলন পূর্বাভাস
├── components/
│   ├── NewsTicker.tsx        # হরাইজন্টাল স্ক্রলিং লাইভ সংবাদ টিকার
│   ├── MapWidget.tsx         # লিফলেট মানচিত্র
│   ├── InteractiveMap.tsx    # মানচিত্র ইঞ্জিন
│   ├── NDVIMap.tsx           # NDVI স্যাটেলাইট মানচিত্র
│   ├── WeatherWidget.tsx     # আবহাওয়া উইজেট
│   ├── MarketWidget.tsx      # বাজার মূল্য উইজেট
│   ├── NewsWidget.tsx        # সংবাদ উইজেট
│   ├── AIChatWidget.tsx      # AI চ্যাট উইজেট
│   ├── PhotoGallery.tsx      # ফটো গ্যালারি
│   ├── DiagnosticModal.tsx   # নির্ণয় মোডাল
│   ├── TopNavbar.tsx         # টপ নেভবার (ডার্ক মোড)
│   ├── BottomNav.tsx         # বটম নেভিগেশন
│   ├── ClientShell.tsx       # ইনস্টল প্রম্পট ও PWA শেল
│   ├── InstallPrompt.tsx     # PWA ইনস্টল প্রম্পট
│   ├── Providers.tsx         # ক্লায়েন্ট প্রোভাইডার র‍্যাপার
│   └── ui/                   # shadcn/ui কম্পোনেন্ট
├── context/
│   ├── LocationContext.tsx    # অ্যাপ-ওয়াইড GPS প্রদানকারী
│   └── LanguageContext.tsx    # বাংলা/ইংরেজি ভাষা প্রদানকারী
└── lib/
    ├── ai-models.ts             # মডেল আইডি ও টাইমআউটের একক উৎস
    ├── ai/gemini.ts             # একক Gemini ক্লায়েন্ট (হেডার-কী, টাইমআউট, মাল্টি-পার্ট জোড়)
    ├── ai/vision.ts             # ফ্রি-টায়ার ভিশন ল্যাডার (সেরা → ভালো, প্রোভাইডার অ্যাডাপ্টার)
    ├── ai/provider-budget.ts    # প্রতি-প্রোভাইডার ফ্রি কোটা লেজার (মিনিট/দিন/কুলডাউন)
    ├── ai-client.ts             # কোটা-সচেতন AI ক্লায়েন্ট (Gemini → OpenRouter → Groq → Gateway → Offline)
    ├── hybrid-analysis.ts       # Gemini + OpenRouter প্যারালাল কনসেনসাস, Groq টাইব্রেকার
    ├── image.ts                 # আপলোড সীমা, ব্রাউজার-সাইড ডাউনস্কেল, সার্ভার-সাইড ভ্যালিডেশন
    ├── safe-url.ts              # ফিড-লিংক স্কিম ভ্যালিডেশন (javascript:/data: ব্লক)
    ├── html-sanitize.ts         # Leaflet HTML সিঙ্কের জন্য এস্কেপিং
    ├── rate-limit.ts            # AI এন্ডপয়েন্টের per-user/per-IP সীমা
    ├── require-auth.ts          # সেশন + অপারেটর গার্ড (/api/dashboard/*)
    ├── openrouter.ts            # ওর্কেস্ট্রেটর — টাস্ক রাউটিং, প্রদানকারী ফলব্যাক
    ├── supabase/
    │   ├── server.ts            # Supabase সার্ভার ক্লায়েন্ট
    │   ├── client.ts            # Supabase ব্রাউজার ক্লায়েন্ট
    │   ├── middleware.ts         # Supabase সেশন রিফ্রেশ
    │   ├── schema.sql           # ডাটাবেস স্কিমা + RLS
    │   └── quota.ts             # কোটা ট্র্যাকিং মডিউল
    ├── cabi/
    │   ├── diagnosticEngine.ts  # CABI নির্ণয় ইঞ্জিন
    │   └── bengaliKeywords.ts   # বাংলা কীওয়ার্ড ম্যাপিং
    ├── cropCalendar.ts       # ফসল মৌসুম ক্যালেন্ডার
    ├── cropDiseases.ts       # রোগ ডেটাবেস
    ├── cropPriceService.ts   # ফসল মূল্য সেবা
    ├── turso.ts              # Turso (LibSQL) সংরক্ষণ — নির্ণয়/ফিডব্যাক/চ্যাট
    ├── geofence.ts           # জমির প্লট (geo-fence) জ্যামিতি ও ভ্যালিডেশন
    ├── push.ts               # Web Push প্রেরণ (bounded concurrency)
    └── weatherService.ts     # আবহাওয়া সেবা

`src/lib/kwi/` — Krishi Weather Intelligence ইঞ্জিন (risk, disease, pest,
recommendation, calendar, explanation) এবং `src/hooks/` — `use-kwi`,
`use-pull-to-refresh`, `use-speech-input`।
```

## শুরু করুন

```bash
# ইনস্টল
npm ci          # অথবা প্রথমবার: npm install

# ডেভেলপমেন্ট
npm run dev

# যাচাই (typecheck → lint → test → build)
npm run verify
```

### টেস্ট

```bash
npm test               # Vitest ইউনিট টেস্ট (CORS, URL সুরক্ষা, geofence, consensus, news extractor)
npm run test:news      # Python extractor-এর রেফারেন্স টেস্ট
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
```

## ডিপ্লয়মেন্ট

### ভার্সেল (প্রাথমিক)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/moniruzjaman/web.krishiai.live)

## CI/CD

দুটি GitHub Actions ওয়ার্কফ্লো সকল পুশে চলে:

| ওয়ার্কফ্লো | ফাইল | যাচাই |
| ----------- | ---- | ----- |
| কৃষি প্রজ্ঞা — Validate | `.github/workflows/validate.yml` | `npm ci` → `typecheck` → `lint` → `test` → `test:news` → `build` |
| কৃষি প্রজ্ঞা — Branding Check | `.github/workflows/branding-check.yml` | ব্র্যান্ডিং ফাইল, মেটা ট্যাগ, ম্যানিফেস্ট, build |

ট্রিগার ব্রাঞ্চ: `main`, `production`, `production-v2`, `v3.0.0`, `v4.0`

> Lint আর `continue-on-error` নয় — ওয়ার্নিং জমলে CI আগে যেমন চুপচাপ পাস করত, এখন আর পাস করবে না (error হলে)।

## এনভায়রনমেন্ট ভেরিয়েবল

| ভেরিয়েবল | প্রয়োজন | বিবরণ |
| ----------- | --------- | --------- |
| `NEXT_PUBLIC_SUPABASE_URL` | হ্যাঁ | Supabase প্রজেক্ট URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | হ্যাঁ | Supabase অ্যানন কী |
| `SUPABASE_SERVICE_ROLE_KEY` | ঐচ্ছিক | সার্ভার-অনলি; `/api/v1/*`, `/api/push/*`, cron |
| `GEMINI_API_KEY` | ঐচ্ছিক | Google Gemini (প্রাথমিক প্রদানকারী) |
| `OPENROUTER_API_KEY` | ঐচ্ছিক | OpenRouter — ভিশন/টেক্সট ফলব্যাক |
| `GROQ_API_KEY` | ঐচ্ছিক | Groq — টেক্সট ফলব্যাক ও টাইব্রেকার |
| `KRISHI_GATEWAY_TOKEN` | ঐচ্ছিক | api.krishiai.live গেটওয়ে (শেষ ফলব্যাক, শুধু chat) |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | ঐচ্ছিক | নির্ণয়/ফিডব্যাক/চ্যাট ইতিহাস সংরক্ষণ |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | ঐচ্ছিক | Web Push |
| `CRON_SECRET` | ঐচ্ছিক | cron সুরক্ষা — `/api/push/send` ও `/api/ai/catalog?force=1` (ফ্রি মডেল তালিকা রিফ্রেশ) |
| `OPERATOR_EMAILS` | প্রোডাকশনে হ্যাঁ | `/api/dashboard/*` ও `?refresh=true` অপারেটর গেট |
| `CORS_ALLOWED_ORIGINS` / `DEV_ALLOWED_ORIGINS` | ঐচ্ছিক | অতিরিক্ত CORS/ডেভ অরিজিন |
| `GEMINI_MODEL` / `OPENROUTER_*_MODEL` / `GROQ_MODEL` / `ZAI_VISION_MODEL` | ঐচ্ছিক | মডেল আইডি ওভাররাইড |
| `*_FREE_RPM` / `*_FREE_RPD` | ঐচ্ছিক | ফ্রি-টায়ার কোটা বাজেট (ভিশন ল্যাডার) |
| `CF_ACCOUNT_ID` / `CF_API_TOKEN` | ঐচ্ছিক | Cloudflare Workers AI (শেষ ভিশন স্তর) |
| `OVH_AI_ENDPOINTS_API_KEY` | ঐচ্ছিক | OVHcloud (কী ছাড়াও প্রতি IP ২/মিনিট চলে) |
| `ZAI_API_KEY` | ঐচ্ছিক | Z.ai GLM-4.6V-Flash (ফ্রি ভিশন) |
| `AI_ALLOW_PAID` | ঐচ্ছিক | `true` করলে ফ্রি-ওনলি গার্ড বন্ধ (পেইড প্ল্যানে যাওয়ার পর) |

> **ডাটাবেস সেটআপ:** `src/lib/supabase/schema.sql` Supabase SQL এডিটরে চালান। ফাইলটি
> পুনরায় চালানো নিরাপদ (idempotent) এবং এতে RLS, কোটা লিমিট ও নতুন ইউজারের
> `profiles` রো তৈরির ট্রিগার আছে। Turso স্কিমা অ্যাপ নিজেই প্রথম রিকোয়েস্টে তৈরি করে।

> রোগ নির্ণয় **Gemini Flash** দিয়ে শুরু হয়, ফ্রি কোটা শেষ হলে → **OpenRouter `:free` ভিশন** →
> **Gemini Flash-Lite** → **Cloudflare Workers AI** → **অফলাইন CABI ইঞ্জিন**। সব স্তরই বিনামূল্যের
> টায়ার, এবং প্রতিটি স্তরের কোটা `docs/VISION-LADDER.md`-এ নথিভুক্ত।

## আরও ডকুমেন্টেশন

- [`docs/API.md`](docs/API.md) — শেয়ার্ড `/api/v1/*` কনট্রাক্ট ও অন্যান্য এন্ডপয়েন্ট
- [`docs/VISION-LADDER.md`](docs/VISION-LADDER.md) — ফ্রি-টায়ার ভিশন অর্কেস্ট্রেশন, কোটা বাজেট ও টিউনিং
- [`docs/FREE-TIER-RISK.md`](docs/FREE-TIER-RISK.md) — খরচ/কোটা ঝুঁকি, কোন ফ্রি প্রোভাইডার প্রোডাকশনে নিষিদ্ধ, মনিটরিং চেকলিস্ট
- [`SECURITY.md`](SECURITY.md) — দুর্বলতা রিপোর্ট করার প্রক্রিয়া ও সিকিউরিটি নোট
- `src/lib/supabase/schema.sql` — ডাটাবেস স্কিমা, RLS পলিসি, কোটা লিমিট

## অবদান

1. `npm ci` → `npm run dev`
2. পিআর খোলার আগে `npm run verify` (typecheck + lint + test + build) পাস করতে হবে
3. `src/lib/cors.ts`, `src/lib/safe-url.ts`, `src/lib/html-sanitize.ts` — এই ইউটিলিটিগুলো
   এড়িয়ে নতুন লোকাল কপি তৈরি করবেন না

## লাইসেন্স

MIT — দেখুন [`LICENSE`](LICENSE)