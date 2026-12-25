"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LIVE_APPS, type LiveAppCategory } from "@/lib/liveApps";

const INTERNAL_TOOLS = [
  { icon: "🌦️", title: "আবহাওয়া বুদ্ধিমত্তা", sub: "১৪ শ্রেণির ঝুঁকি, রোগ পূর্বাভাস, ফসল ক্যালেন্ডার ও AI সুপারিশ", cat: "KWI ENGINE", to: "/weather-intelligence", color: "#0369a1", bg: "#e0f2fe" },
  { icon: "🌿", title: "উদ্ভিদ স্বাস্থ্য বিশেষজ্ঞ", sub: "CABI Plantwise পদ্ধতিতে পেশাদার রোগ নির্ণয়", cat: "PLANT HEALTH", to: "/tools/plant-health", color: "#ca8a04", bg: "#fef9c3" },
  { icon: "🧪", title: "বালাইনাশক বিশেষজ্ঞ", sub: "মিক্সিং চেক, IRAC/FRAC রোটেশন ও সতর্কতা", cat: "PESTICIDE", to: "/tools/pesticide", color: "#b91c1c", bg: "#fee2e2" },
  { icon: "🏺", title: "মৃত্তিকা অডিট", sub: "সার ক্যালকুলেটর, pH বিশ্লেষণ ও মাটি নির্ণয়", cat: "SOIL SCIENCE", to: "/tools/soil", color: "#9d174d", bg: "#fce7f3" },
  { icon: "🌾", title: "শস্য তথ্যভাণ্ডার", sub: "ফসলের চাষ পদ্ধতি, রোগ প্রতিকার ও পরিচর্যা", cat: "CROP LIBRARY", to: "/tools/crop-library", color: "#166534", bg: "#dcfce7" },
  { icon: "📈", title: "ফলন পূর্বাভাস", sub: "ফলন অনুমান, আয় হিসাব ও মৌসুম ক্যালেন্ডার", cat: "YIELD FORECAST", to: "/tools/yield", color: "#6d28d9", bg: "#ede9fe" },
  { icon: "💧", title: "স্মার্ট সেচ ব্যবস্থাপনা", sub: "সেচ সময়সূচি, পানি ক্যালকুলেটর ও পানি সাশ্রয়", cat: "IRRIGATION", to: "/tools/irrigation", color: "#0e7490", bg: "#cffafe" },
  { icon: "🛰️", title: "স্যাটেলাইট মনিটরিং", sub: "NDVI ম্যাপিং, ফসল স্বাস্থ্য ও মৌসুম তুলনা", cat: "SATELLITE", to: "/tools/satellite", color: "#1d4ed8", bg: "#dbeafe" },
  { icon: "📅", title: "ফসল ক্যালেন্ডার", sub: "১০টি প্রধান ফসলের মৌসুম, রোগ ও পোকার ঝুঁকি", cat: "CROP CALENDAR", to: "/tools/crop-calendar", color: "#0891b2", bg: "#cffafe" },
  { icon: "🧠", title: "স্মার্ট সিদ্ধান্ত", sub: "আবহাওয়া, বাজার ও মৌসুম মিলিয়ে ফসল নির্বাচন", cat: "SMART DECISION", to: "/tools/smart-decision", color: "#7c3aed", bg: "#ede9fe" }
] as const;

const CATEGORY_LABELS: Record<LiveAppCategory | "all", string> = {
  all: "সব অ্যাপ",
  core: "মূল কৃষি প্ল্যাটফর্ম",
  field: "মাঠ ও নিবন্ধন",
  learning: "শিক্ষা ও রেফারেন্স",
  research: "গবেষণা ও অন্যান্য",
  alternate: "বিকল্প / পূর্ববর্তী সংস্করণ"
};

function AppPreview({ src, title, icon }: { src: string | null; title: string; icon: string }) {
  const [failed, setFailed] = useState(!src);
  return (
    <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-emerald-50 via-green-100 to-teal-100 dark:from-emerald-950 dark:via-green-950 dark:to-teal-950">
      {!failed && src ? (
        <img src={src} alt={title + " preview"} loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/70 bg-white/75 text-4xl shadow-sm dark:border-white/10 dark:bg-gray-900/60">{icon}</div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/45 to-transparent" />
      <span className="absolute bottom-2 left-3 text-[10px] font-bold tracking-widest text-white drop-shadow">APP PREVIEW</span>
    </div>
  );
}

export default function ToolsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<LiveAppCategory | "all">("all");
  const filteredApps = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return LIVE_APPS.filter((app) => {
      const matchesCategory = category === "all" || app.category === category;
      const haystack = (app.title + " " + app.description + " " + app.id).toLocaleLowerCase();
      return matchesCategory && (!q || haystack.includes(q));
    });
  }, [query, category]);

  return (
    <div className="min-h-screen bg-gray-50 pb-8 dark:bg-gray-950">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#123d2d] via-[#1b6a49] to-[#0e7490] px-4 pb-7 pt-6 text-white">
        <div className="pointer-events-none absolute -right-8 -top-10 text-[150px] opacity-[0.08]">🌾</div>
        <p className="mb-2 text-[10px] font-bold tracking-[0.22em] text-white/65">KRISHIAI · DIGITAL AGRICULTURE</p>
        <h1 className="mb-2 text-2xl font-extrabold">কৃষি টুলস ও লাইভ অ্যাপ</h1>
        <p className="max-w-xl text-xs leading-relaxed text-white/75">এক জায়গা থেকে কৃষি প্রজ্ঞা-এর নিজস্ব টুল, মাঠপর্যায়ের অ্যাপ, শেখার উপকরণ ও অন্যান্য প্রকাশিত প্রকল্প খুলুন।</p>
        <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-semibold">
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">📱 মোবাইল-প্রথম</span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">🌐 {LIVE_APPS.length}টি প্রকাশিত অ্যাপ</span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">🆓 Free-first</span>
        </div>
      </section>

      <div className="space-y-7 px-4 pt-5">
        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">এই প্ল্যাটফর্মের অন্তর্নির্মিত টুল</h2>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">কৃষি প্রজ্ঞা-এর ভেতরে সরাসরি ব্যবহার করুন</p>
            </div>
            <span className="rounded-full bg-green-100 px-2.5 py-1 text-[10px] font-bold text-green-800 dark:bg-green-900/40 dark:text-green-300">১০টি টুল</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {INTERNAL_TOOLS.map((tool) => (
              <Link key={tool.to} href={tool.to} className="group flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-3.5 no-underline shadow-sm transition hover:-translate-y-0.5 hover:border-green-300 hover:shadow-md dark:border-gray-800 dark:bg-gray-900">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl" style={{ background: tool.bg }}>{tool.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] font-bold tracking-widest" style={{ color: tool.color }}>{tool.cat}</span>
                  <span className="mt-0.5 block text-sm font-bold text-gray-900 dark:text-gray-100">{tool.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">{tool.sub}</span>
                </span>
                <span className="text-lg text-green-600 transition group-hover:translate-x-1">›</span>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">আমাদের সব লাইভ অ্যাপ</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">প্রতিটি কার্ডে অ্যাপের নিজস্ব social preview বা brand icon দেখানো হয়েছে। কোনো preview অনুপস্থিত বা লোড না হলে পরিচিতিমূলক আইকন দেখাবে।</p>
          </div>
          <label htmlFor="app-search" className="mb-2 block text-[11px] font-semibold text-gray-700 dark:text-gray-300">অ্যাপ খুঁজুন</label>
          <input id="app-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="নাম, কাজ বা প্রকল্প লিখুন…" className="mb-3 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-sm text-gray-900 outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100" />
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {(Object.keys(CATEGORY_LABELS) as (LiveAppCategory | "all")[]).map((key) => (
              <button key={key} type="button" onClick={() => setCategory(key)} className={"shrink-0 rounded-full border px-3 py-2 text-[10px] font-bold transition " + (category === key ? "border-green-700 bg-green-700 text-white" : "border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300")}>
                {CATEGORY_LABELS[key]}
              </button>
            ))}
          </div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">{filteredApps.length}টি অ্যাপ দেখানো হচ্ছে</span>
            <a href="https://moniruzjaman.github.io/portfolio/" target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-green-700 no-underline hover:underline dark:text-green-400">পূর্ণ পোর্টফোলিও ↗</a>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredApps.map((app) => (
              <article key={app.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-800 dark:bg-gray-900">
                <a href={app.url} target="_blank" rel="noopener noreferrer" className="block no-underline">
                  <AppPreview src={app.image} title={app.title} icon={app.icon} />
                  <div className="p-3.5">
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold leading-snug text-gray-900 dark:text-gray-100">{app.title}</h3>
                      <span className="shrink-0 rounded-full bg-green-100 px-2 py-1 text-[9px] font-bold text-green-800 dark:bg-green-900/40 dark:text-green-300">LIVE</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-gray-600 dark:text-gray-400">{app.description}</p>
                    {app.isAlternate && <p className="mt-2 text-[9px] font-semibold text-amber-700 dark:text-amber-400">বিকল্প / পূর্ববর্তী সংস্করণ</p>}
                  </div>
                </a>
                <div className="flex items-center justify-between border-t border-gray-100 px-3.5 py-2.5 dark:border-gray-800">
                  <span className="text-[9px] font-medium text-gray-400">{CATEGORY_LABELS[app.category]}</span>
                  <a href={app.repoUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-gray-600 no-underline hover:text-green-700 hover:underline dark:text-gray-300 dark:hover:text-green-400">GitHub ↗</a>
                </div>
              </article>
            ))}
          </div>
          {filteredApps.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">কোনো অ্যাপ পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন।</p>}
        </section>
        <p className="pb-5 text-center text-[10px] leading-relaxed text-gray-400">অ্যাপ তালিকার উৎস: Portfolio repository-এর generated deployment registry; এতে live deployment ও প্রকাশিত GitHub Pages entry অন্তর্ভুক্ত।</p>
      </div>
    </div>
  );
}
