"use client";

import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";

const AUTHOR_URL = "https://moniruzjaman.github.io/portfolio/";
const REPO_URL = "https://github.com/moniruzjaman/web.krishiai.live";

export default function AboutPage() {
  const { lang } = useLanguage();
  const en = lang === "en";
  const features = en
    ? [
        ["🌿", "Crop health & diagnosis", "CABI-inspired observation, differential diagnosis, field verification and IPM-oriented guidance."],
        ["🌦️", "Weather intelligence", "Location-aware weather context, crop-risk signals, seasonal calendars and explainable recommendations."],
        ["🌱", "Crop and soil knowledge", "Crop library, soil and fertilizer tools, irrigation planning and yield estimation."],
        ["💹", "Market and farm decisions", "Market information, crop planning and practical decision support."],
        ["🤖", "AI assistant", "Bangla-first chat and image-assisted workflows with free-quota-aware provider fallback."],
        ["📲", "Installable PWA", "Responsive mobile-first experience with selected offline-friendly capabilities."]
      ]
    : [
        ["🌿", "ফসলের স্বাস্থ্য ও রোগ নির্ণয়", "CABI-অনুপ্রাণিত পর্যবেক্ষণ, সম্ভাব্য কারণ তুলনা, মাঠ যাচাই এবং IPM-ভিত্তিক পরামর্শ।"],
        ["🌦️", "আবহাওয়া বুদ্ধিমত্তা", "অবস্থানভিত্তিক আবহাওয়া, ফসলের ঝুঁকি, মৌসুম ক্যালেন্ডার ও ব্যাখ্যাসহ সুপারিশ।"],
        ["🌱", "ফসল ও মাটি বিষয়ক জ্ঞান", "ফসল তথ্যভাণ্ডার, মাটি ও সার টুল, সেচ পরিকল্পনা এবং ফলন অনুমান।"],
        ["💹", "বাজার ও খামার সিদ্ধান্ত", "বাজার তথ্য, ফসল পরিকল্পনা এবং ব্যবহারিক সিদ্ধান্ত গ্রহণে সহায়তা।"],
        ["🤖", "AI কৃষি সহকারী", "বাংলা-প্রথম চ্যাট ও ছবি-সহায়ক কাজ; বিনামূল্যের কোটা অনুযায়ী AI provider fallback।"],
        ["📲", "ইনস্টলযোগ্য PWA", "মোবাইল-প্রথম responsive অভিজ্ঞতা এবং নির্বাচিত offline-friendly সুবিধা।"]
      ];
  const sources = en
    ? ["DAE and national agricultural extension references", "BARC, BARI, BRRI and SRDI publications and recommendations", "CABI / Plantwise diagnostic and IPM learning references", "Department of Agricultural Marketing (DAM) market information", "Open-Meteo weather data and OpenStreetMap / Nominatim mapping services"]
    : ["কৃষি সম্প্রসারণ অধিদপ্তর (DAE) ও জাতীয় কৃষি সম্প্রসারণ রেফারেন্স", "BARC, BARI, BRRI ও SRDI-এর প্রকাশনা ও সুপারিশ", "CABI / Plantwise রোগ নির্ণয় ও IPM শেখার রেফারেন্স", "কৃষি বিপণন অধিদপ্তর (DAM)-এর বাজার তথ্য", "Open-Meteo আবহাওয়া তথ্য এবং OpenStreetMap / Nominatim মানচিত্র সেবা"];

  return (
    <div className="min-h-screen bg-gray-50 pb-10 dark:bg-gray-950">
      <header className="bg-gradient-to-br from-[#123d2d] via-[#1b6a49] to-[#0e7490] px-5 pb-8 pt-7 text-white">
        <p className="text-[10px] font-bold tracking-[0.2em] text-white/60">KRISHI PROGGYA · ABOUT</p>
        <h1 className="mt-2 text-2xl font-extrabold">{en ? "About Krishi Proggya" : "কৃষি প্রজ্ঞা সম্পর্কে"}</h1>
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-white/80">
          {en ? "A Bangla-first smart agriculture platform connecting field observations, trusted knowledge and practical digital tools." : "মাঠের পর্যবেক্ষণ, নির্ভরযোগ্য কৃষি জ্ঞান এবং ব্যবহারিক ডিজিটাল টুলকে একত্রে যুক্ত করা বাংলা-প্রথম স্মার্ট কৃষি প্ল্যাটফর্ম।"}
        </p>
      </header>

      <div className="space-y-6 px-4 pt-5">
        <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">{en ? "Purpose" : "উদ্দেশ্য"}</h2>
          <p className="mt-2 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
            {en ? "Krishi Proggya helps farmers, learners and agricultural extension professionals find useful crop, weather, soil, market and learning resources in one accessible place. It is designed to make information easier to discover, understand and act on." : "কৃষক, শিক্ষার্থী ও কৃষি সম্প্রসারণকর্মীদের জন্য ফসল, আবহাওয়া, মাটি, বাজার এবং শেখার উপকরণ এক জায়গায় সহজে খুঁজে পাওয়া, বোঝা ও কাজে লাগানোর সুযোগ তৈরি করাই কৃষি প্রজ্ঞার লক্ষ্য।"}
          </p>
        </section>

        <section>
          <h2 className="mb-3 text-base font-extrabold text-gray-900 dark:text-gray-100">{en ? "What you can do" : "যে কাজগুলো করতে পারবেন"}</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {features.map(([icon, title, description]) => (
              <article key={title} className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-gray-800 dark:bg-gray-900">
                <div className="text-xl">{icon}</div>
                <h3 className="mt-2 text-sm font-bold text-gray-900 dark:text-gray-100">{title}</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-gray-600 dark:text-gray-400">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">{en ? "Knowledge sources & services" : "জ্ঞানসূত্র ও ব্যবহৃত সেবা"}</h2>
          <ul className="mt-3 space-y-2">
            {sources.map((source) => <li key={source} className="flex gap-2 text-[11px] leading-relaxed text-gray-600 dark:text-gray-300"><span className="text-green-600">✓</span><span>{source}</span></li>)}
          </ul>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
          <h2 className="text-sm font-extrabold text-amber-900 dark:text-amber-200">{en ? "Responsible use" : "দায়িত্বশীল ব্যবহার"}</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-100/80">
            {en ? "AI outputs and automated risk signals are decision support, not a substitute for field inspection, laboratory confirmation, registered product labels or official advice. Verify crop symptoms and local recommendations before taking action. Provider free quotas and availability can change." : "AI-এর উত্তর ও স্বয়ংক্রিয় ঝুঁকি সংকেত সিদ্ধান্ত গ্রহণে সহায়ক—এগুলো মাঠ পরিদর্শন, পরীক্ষাগারের নিশ্চিতকরণ, নিবন্ধিত পণ্যের লেবেল বা সরকারি পরামর্শের বিকল্প নয়। ব্যবস্থা নেওয়ার আগে লক্ষণ ও স্থানীয় সুপারিশ যাচাই করুন। AI provider-এর বিনামূল্যের কোটা ও প্রাপ্যতা পরিবর্তিত হতে পারে।"}
          </p>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">{en ? "Author" : "লেখক ও নির্মাতা"}</h2>
          <div className="mt-3 flex items-start gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-green-100 text-2xl dark:bg-green-900/40">👨‍🌾</div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-extrabold text-gray-900 dark:text-gray-100">Abu Md. Moniruzjaman</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-gray-600 dark:text-gray-400">
                {en ? "Additional Deputy Director (Horticulture), Department of Agricultural Extension, Kurigram, Bangladesh." : "অতিরিক্ত উপপরিচালক (উদ্যানতত্ত্ব), কৃষি সম্প্রসারণ অধিদপ্তর, কুড়িগ্রাম, বাংলাদেশ।"}
              </p>
              <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[11px] font-bold text-green-700 no-underline hover:underline dark:text-green-400">{en ? "Author portfolio ↗" : "লেখকের পোর্টফোলিও ↗"}</a>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
            <a href="https://github.com/moniruzjaman" target="_blank" rel="noopener noreferrer" className="rounded-full border border-gray-200 px-3 py-1.5 text-[10px] font-semibold text-gray-600 no-underline dark:border-gray-700 dark:text-gray-300">GitHub</a>
            <a href="https://www.facebook.com/moniruzjaman2021" target="_blank" rel="noopener noreferrer" className="rounded-full border border-gray-200 px-3 py-1.5 text-[10px] font-semibold text-gray-600 no-underline dark:border-gray-700 dark:text-gray-300">Facebook</a>
            <a href="https://www.linkedin.com/in/abu-md-moniruzjaman-a55b5034/" target="_blank" rel="noopener noreferrer" className="rounded-full border border-gray-200 px-3 py-1.5 text-[10px] font-semibold text-gray-600 no-underline dark:border-gray-700 dark:text-gray-300">LinkedIn</a>
            <a href="https://www.youtube.com/@AgriWisdomBd" target="_blank" rel="noopener noreferrer" className="rounded-full border border-gray-200 px-3 py-1.5 text-[10px] font-semibold text-gray-600 no-underline dark:border-gray-700 dark:text-gray-300">Agri Wisdom YouTube</a>
          </div>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-gray-100">{en ? "Project information" : "প্রকল্পের তথ্য"}</h2>
          <dl className="mt-3 space-y-2 text-[11px]">
            <div className="flex justify-between gap-3"><dt className="text-gray-500">{en ? "Website" : "ওয়েবসাইট"}</dt><dd><a href="https://web.krishiai.live" className="font-semibold text-green-700 dark:text-green-400">web.krishiai.live</a></dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500">{en ? "Source code" : "সোর্স কোড"}</dt><dd><a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-green-700 dark:text-green-400">GitHub repository ↗</a></dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500">{en ? "Technology" : "প্রযুক্তি"}</dt><dd className="text-right text-gray-700 dark:text-gray-300">Next.js · React · TypeScript · Tailwind · Supabase · PWA</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500">{en ? "Cost approach" : "ব্যবহার নীতি"}</dt><dd className="text-right text-gray-700 dark:text-gray-300">{en ? "Free-first" : "Free-first · বিনামূল্য অগ্রাধিকার"}</dd></div>
          </dl>
          <p className="mt-3 text-[10px] leading-relaxed text-gray-400">{en ? "কৃষি প্রজ্ঞা (Krishi Proggya) is an independent digital agriculture project and is not an official government portal or an endorsement by DAE." : "কৃষি প্রজ্ঞা একটি স্বতন্ত্র ডিজিটাল কৃষি প্রকল্প; এটি সরকারি পোর্টাল নয় এবং DAE-এর আনুষ্ঠানিক অনুমোদন বা সমর্থন হিসেবে উপস্থাপিত নয়।"}</p>
          <Link href="/tools" className="mt-4 inline-flex rounded-full bg-green-700 px-4 py-2 text-[11px] font-bold text-white no-underline">{en ? "Explore all tools" : "সব টুল দেখুন"} →</Link>
        </section>
      </div>
    </div>
  );
}
