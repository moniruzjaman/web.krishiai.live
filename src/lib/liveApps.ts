// Snapshot from moniruzjaman/portfolio generated deployment registry (2026-12-24).
// Static data avoids browser-side GitHub API calls, API keys and quota dependencies.
export type LiveAppCategory = "core" | "field" | "learning" | "research" | "alternate";
export interface LiveApp { id: string; title: string; description: string; url: string; repoUrl: string; image: string | null; icon: string; category: LiveAppCategory; isAlternate: boolean; }
export const LIVE_APPS: LiveApp[] = [
  {
    "id": "diagnosis_game",
    "title": "Agri Wisdom — Game Hub",
    "description": "বাংলা-প্রথম কৃষি শেখার গেম ও সিমুলেশন—ফসল পর্যবেক্ষণ, রোগ নির্ণয়, IPM এবং খামার-সিদ্ধান্ত অনুশীলন করুন।",
    "url": "https://diagnosis-game.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/diagnosis_game",
    "image": "https://diagnosis-game.vercel.app/og/og-hub-v9.jpg",
    "icon": "🎮",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "AgriChem-Guide-Pest-Control-Database",
    "title": "PesticideNext",
    "description": "DAE-নিবন্ধিত বালাইনাশক তথ্য, IRAC/FRAC/HRAC MoA, ট্যাংক-মিশ্রণ যাচাই, ডোজ ও নিরাপত্তা রেফারেন্স।",
    "url": "https://pest-next.krishiai.live",
    "repoUrl": "https://github.com/moniruzjaman/AgriChem-Guide-Pest-Control-Database",
    "image": null,
    "icon": "🧪",
    "category": "core",
    "isAlternate": false
  },
  {
    "id": "cabi-diagnosis",
    "title": "উদ্ভিদ গোয়েন্দা (Plant Detective)",
    "description": "CABI Plantwise-এর ধাপভিত্তিক পদ্ধতিতে ফসলের সমস্যা পর্যবেক্ষণ, কারণ যাচাই, রোগ নির্ণয় ও IPM সিদ্ধান্ত শিখুন।",
    "url": "https://cabi.krishiai.live",
    "repoUrl": "https://github.com/moniruzjaman/cabi-diagnosis",
    "image": "https://cabi.krishiai.live/og-share.png",
    "icon": "🌿",
    "category": "core",
    "isAlternate": false
  },
  {
    "id": "diagnosis-assistant",
    "title": "CABI Plant Diagnosis Assistant",
    "description": "CABI-ভিত্তিক ফসল সমস্যা শনাক্তকরণ সহায়ক—লক্ষণ, সম্ভাব্য কারণ ও মাঠ যাচাইয়ের ধাপ।",
    "url": "https://diagnosis-assistant-eosin.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/diagnosis-assistant",
    "image": null,
    "icon": "🔬",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "plantation-tracker",
    "title": "Plantation Tracker",
    "description": "বৃক্ষরোপণ তথ্য সংগ্রহ, GPS-ভিত্তিক পর্যবেক্ষণ এবং রোপণ কার্যক্রম ট্র্যাকিং।",
    "url": "https://plantation.krishiai.live",
    "repoUrl": "https://github.com/moniruzjaman/plantation-tracker",
    "image": null,
    "icon": "🌳",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "training-hub",
    "title": "Training Hub",
    "description": "যেকোনো বিষয়ে প্রশিক্ষণ সেশন তৈরি, শেখার উপকরণ খোঁজা এবং প্রশিক্ষণ-সহায়ক কনটেন্ট সাজানোর সাধারণ হাব।",
    "url": "https://training-hub-bice.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/training-hub",
    "image": "https://training-hub-bice.vercel.app/icon.svg",
    "icon": "🎓",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "gap-brinjal",
    "title": "GAP Brinjal Training Portal",
    "description": "বাংলাদেশে বেগুনের Good Agricultural Practices (GAP) শেখা, যাচাই ও প্রশিক্ষণের দ্বিভাষিক পোর্টাল।",
    "url": "https://gap-brinjal-krishi-ai-team.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/gap-brinjal",
    "image": null,
    "icon": "🍆",
    "category": "core",
    "isAlternate": false
  },
  {
    "id": "fertilizer-handbook-2024",
    "title": "FRG 2024 — Fertilizer Guide",
    "description": "BARC-এর Fertilizer Recommendation Guide 2024 থেকে সার সুপারিশ ও পুষ্টি ব্যবস্থাপনা দ্রুত খুঁজুন।",
    "url": "https://moniruzjaman.github.io/fertilizer-handbook-2024/",
    "repoUrl": "https://github.com/moniruzjaman/fertilizer-handbook-2024",
    "image": "https://moniruzjaman.github.io/fertilizer-handbook-2024/og/og-1200x630.png",
    "icon": "📗",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "diagnostic-field-guide",
    "title": "উদ্ভিদ রোগনির্ণয় ফিল্ড গাইড",
    "description": "CABI Plantwise Diagnostic Field Guide-এর বাংলা PWA—লক্ষণ, ছবি, ফিল্ড ড্যাশবোর্ড, বুকমার্ক ও অডিওসহ।",
    "url": "https://moniruzjaman.github.io/diagnostic-field-guide/",
    "repoUrl": "https://github.com/moniruzjaman/diagnostic-field-guide",
    "image": "https://moniruzjaman.github.io/diagnostic-field-guide/og-image.jpg?v=5",
    "icon": "📖",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "pesticide-field-guide",
    "title": "Pesticide Field Guide",
    "description": "কৃষি সম্প্রসারণ কর্মকর্তাদের জন্য অনুসন্ধানযোগ্য, MoA ও প্রতিরোধ ব্যবস্থাপনাভিত্তিক বালাইনাশক ফিল্ড গাইড।",
    "url": "https://pesticide-field-guide.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/pesticide-field-guide",
    "image": null,
    "icon": "🧴",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "krishi-ai",
    "title": "কৃষি প্রজ্ঞা — Agricultural Assistant",
    "description": "কৃষি প্রজ্ঞা — বাংলাদেশের কৃষকদের জন্য বাংলা-প্রথম কৃষি জ্ঞান, ফসল, রোগ, আবহাওয়া ও মাঠভিত্তিক পরামর্শ।",
    "url": "https://krishiai.live",
    "repoUrl": "https://github.com/moniruzjaman/krishi-ai",
    "image": null,
    "icon": "🤖",
    "category": "core",
    "isAlternate": false
  },
  {
    "id": "frg-2024-ebook",
    "title": "সার সুপারিশমালা হ্যান্ডবই ২০২৪",
    "description": "BARC-এর সার সুপারিশমালা হ্যান্ডবই ২০২৪-এর বাংলা ই-বুক সংস্করণ।",
    "url": "https://moniruzjaman.github.io/frg-2024-ebook/",
    "repoUrl": "https://github.com/moniruzjaman/frg-2024-ebook",
    "image": "https://moniruzjaman.github.io/frg-2024-ebook/og-image.jpg?v=3",
    "icon": "🌱",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "soil-media-portal",
    "title": "AgriMedia Portal",
    "description": "কৃষি প্রশিক্ষণ, ছবি, ভিডিও ও অন্যান্য মাল্টিমিডিয়া শেখার উপকরণের পোর্টাল।",
    "url": "https://moniruzjaman.github.io/soil-media-portal/",
    "repoUrl": "https://github.com/moniruzjaman/soil-media-portal",
    "image": null,
    "icon": "🎬",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "knowledge-hub",
    "title": "Knowledge Hub",
    "description": "কৃষি, প্রযুক্তি ও জ্ঞান ভাগাভাগির ব্যক্তিগত প্রকাশনা ও রিসোর্স হাব।",
    "url": "https://knowledge-hub-alpha-khaki.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/knowledge-hub",
    "image": "https://knowledge-hub-alpha-khaki.vercel.app/favicon.svg",
    "icon": "📚",
    "category": "research",
    "isAlternate": false
  },
  {
    "id": "e-bill-system",
    "title": "E-Bill System",
    "description": "ই-বিল ব্যবস্থাপনার ধারণা বোঝার জন্য একটি ডেমো অ্যাপ।",
    "url": "https://e-bill-system.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/e-bill-system",
    "image": "https://e-bill-system.vercel.app/social-preview.png",
    "icon": "🧾",
    "category": "research",
    "isAlternate": false
  },
  {
    "id": "nursery-report",
    "title": "Kurigram Nursery Report",
    "description": "কুড়িগ্রাম জেলার নার্সারি তথ্য ও প্রতিবেদন ব্যবস্থাপনার সহায়ক অ্যাপ।",
    "url": "https://kurigram-nursery-2026.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/nursery-report",
    "image": "https://kurigram-nursery-2026.vercel.app/cover.png",
    "icon": "🌿",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "pesticide_act_2018",
    "title": "বালাইনাশক আইন ২০১৮ — Field Guide",
    "description": "বাংলাদেশের বালাইনাশক আইন ২০১৮-এর খুচরা বিক্রেতা ও মাঠকর্মীদের জন্য সমন্বিত ফিল্ড গাইড।",
    "url": "https://pesticideact2018.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/pesticide_act_2018",
    "image": "https://raw.githubusercontent.com/moniruzjaman/pesticide_act_2018/main/public/og-image.png",
    "icon": "⚖️",
    "category": "learning",
    "isAlternate": false
  },
  {
    "id": "bnp_policy",
    "title": "Bangladesh Agriculture & Governance Policy Portal",
    "description": "কৃষি ও শাসনব্যবস্থা সংস্কার-সম্পর্কিত নীতি, তথ্য ও মাল্টিমিডিয়া রিসোর্স।",
    "url": "https://bnp-policy.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/bnp_policy",
    "image": "https://bnp-policy.vercel.app/bnp-icon.png",
    "icon": "🏛️",
    "category": "research",
    "isAlternate": false
  },
  {
    "id": "plantation-submission-system",
    "title": "Plantation Submission System",
    "description": "GPS, জিও-ফেন্সিং ও অফলাইন সুবিধাসহ বৃক্ষরোপণ তথ্য জমা, যাচাই ও পর্যবেক্ষণ।",
    "url": "https://plantation-submission-system.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/plantation-submission-system",
    "image": null,
    "icon": "🗺️",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "plantation-tracker-v1",
    "title": "Plantation Tracker V1",
    "description": "বৃক্ষরোপণ তথ্য সংগ্রহ ও অফলাইন ডেটাবেজ ব্যবস্থাপনার PWA সংস্করণ।",
    "url": "https://plantation-tracker-v1.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/plantation-tracker-v1",
    "image": "https://plantation-tracker-v1.vercel.app/apple-touch-icon.png",
    "icon": "🌲",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "kurigram_nursery_registry",
    "title": "Kurigram Nursery Registry",
    "description": "কুড়িগ্রামের নার্সারির অবস্থান, চারা-তথ্য ও ম্যাপিংয়ের অফলাইন-প্রথম GIS অ্যাপ।",
    "url": "https://kurigram-nursery-registry.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/kurigram_nursery_registry",
    "image": "https://kurigram-nursery-registry.vercel.app/logo.svg",
    "icon": "📍",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "krishak-card",
    "title": "কৃষক কার্ড — Farmers Card",
    "description": "কৃষক কার্ড-সংক্রান্ত ড্যাশবোর্ড ও তথ্য ব্যবস্থাপনার অ্যাপ।",
    "url": "https://krishak-card.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/krishak-card",
    "image": "https://krishak-card.vercel.app/favicon.svg",
    "icon": "🪪",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "nursery-form-2",
    "title": "Nursery Seedling Proposal Form",
    "description": "বেসরকারি নার্সারির চারা ও নার্সারি-তথ্য প্রস্তাব জমা দেওয়ার ফর্ম।",
    "url": "https://nursery-form-2.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/nursery-form-2",
    "image": "https://nursery-form-2.vercel.app/pwa-192x192.svg",
    "icon": "📝",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "app.krishiai",
    "title": "GreenLoop 3.0",
    "description": "GreenLoop 3.0-এর মোবাইল অ্যাপ—বর্জ্য থেকে সম্পদ ও সার্কুলার কৃষি ধারণা।",
    "url": "https://app-krishiai.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/app.krishiai",
    "image": "https://app-krishiai.vercel.app/assets/media/greenloop_banner.png",
    "icon": "♻️",
    "category": "research",
    "isAlternate": false
  },
  {
    "id": "krishiai4.0",
    "title": "কৃষি প্রজ্ঞা 4.0 · পূর্ববর্তী সংস্করণ",
    "description": "কৃষি প্রজ্ঞার আগের একটি বিকল্প সংস্করণ।",
    "url": "https://krishiai4-0.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/krishiai4.0",
    "image": null,
    "icon": "🤖",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "KrishiAI-3.0",
    "title": "কৃষি প্রজ্ঞা 3.0 · পূর্ববর্তী সংস্করণ",
    "description": "কৃষি প্রজ্ঞা স্মার্ট কৃষি ইকোসিস্টেমের একটি পূর্ববর্তী সংস্করণ।",
    "url": "https://krishi-ai-3-0-ashy.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/KrishiAI-3.0",
    "image": null,
    "icon": "🌾",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "krishiai-v2",
    "title": "কৃষি প্রজ্ঞা v2 · পূর্ববর্তী সংস্করণ",
    "description": "কৃষি প্রজ্ঞার একটি পূর্ববর্তী সংস্করণ—বাংলা কৃষি পরামর্শ ও সহায়তা।",
    "url": "https://krishiai-v2.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/krishiai-v2",
    "image": "https://krishiai-v2.vercel.app/og-image.svg",
    "icon": "🌾",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "producer-register",
    "title": "GAP Producer Register",
    "description": "GAP উৎপাদকদের নিবন্ধন, লগবুক ও প্রোফাইল তথ্য ব্যবস্থাপনা।",
    "url": "https://producer-register.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/producer-register",
    "image": "https://producer-register.vercel.app/gap.png",
    "icon": "🧑‍🌾",
    "category": "field",
    "isAlternate": false
  },
  {
    "id": "krishak-card-v2",
    "title": "Krishak Card v2",
    "description": "কৃষক কার্ড ব্যবস্থার আরেকটি লাইভ সংস্করণ।",
    "url": "https://krishak-card-v2.krishiai.live",
    "repoUrl": "https://github.com/moniruzjaman/krishak-card-v2",
    "image": null,
    "icon": "🪪",
    "category": "alternate",
    "isAlternate": true
  },
  {
    "id": "cirdap-greenloop3.0",
    "title": "GreenLoop 3.0 — CIRDAP",
    "description": "CIRDAP Innovation Challenge 2026-এর GreenLoop 3.0 ধারণা ও প্রকল্প উপস্থাপনা।",
    "url": "https://cirdap-greenloop3-0.vercel.app",
    "repoUrl": "https://github.com/moniruzjaman/cirdap-greenloop3.0",
    "image": "https://cirdap-greenloop3-0.vercel.app/assets/media/greenloop_banner.png",
    "icon": "♻️",
    "category": "research",
    "isAlternate": false
  },
  {
    "id": "nursery-guidelines-2008",
    "title": "নার্সারি আইন, ২০০৮ — বাংলা ই-বুক",
    "description": "বাংলাদেশের নার্সারি আইন ২০০৮-এর বাংলা ই-বুক—অধ্যায়ভিত্তিক পাঠ ও দ্রুত রেফারেন্স।",
    "url": "https://moniruzjaman.github.io/nursery-guidelines-2008/",
    "repoUrl": "https://github.com/moniruzjaman/nursery-guidelines-2008",
    "image": "https://moniruzjaman.github.io/nursery-guidelines-2008/og-image.jpg",
    "icon": "📘",
    "category": "learning",
    "isAlternate": false
  }
];
