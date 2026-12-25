"use client";

import { useState } from "react";

const GUIDES = [
  {
    title: "উদ্ভিদ রোগনির্ণয় ফিল্ড গাইড",
    subtitle: "CABI Plantwise Diagnostic Field Guide — বাংলা PWA",
    description: "৯টি অধ্যায়, রোগ ও উপসর্গের ছবি, ফিল্ড ড্যাশবোর্ড, বুকমার্ক, বাংলা অডিও এবং অফলাইন পাঠ।",
    site: "https://moniruzjaman.github.io/diagnostic-field-guide/",
    repo: "https://github.com/moniruzjaman/diagnostic-field-guide",
    image: "https://moniruzjaman.github.io/diagnostic-field-guide/og-image.jpg?v=5",
    icon: "📖",
    badge: "GitHub Pages"
  },
  {
    title: "নার্সারি আইন, ২০০৮",
    subtitle: "বাংলা ই-বুক ওয়েব রিডার",
    description: "নার্সারি আইন ও বিধিমালা অধ্যায়ভিত্তিক পড়া, অনুসন্ধান এবং দ্রুত রেফারেন্সের জন্য।",
    site: "https://moniruzjaman.github.io/nursery-guidelines-2008/",
    repo: "https://github.com/moniruzjaman/nursery-guidelines-2008",
    image: "https://moniruzjaman.github.io/nursery-guidelines-2008/og-image.jpg",
    icon: "📘",
    badge: "GitHub Pages"
  },
  {
    title: "Pesticide Field Guide",
    subtitle: "Resistance-aware pesticide reference",
    description: "কৃষি সম্প্রসারণ কর্মকর্তাদের জন্য অনুসন্ধানযোগ্য বালাইনাশক রেফারেন্স ও ডেটাবেস সংযোগ।",
    site: "https://pesticide-field-guide.vercel.app/",
    repo: "https://github.com/moniruzjaman/pesticide-field-guide",
    image: null,
    icon: "🧴",
    badge: "Live app"
  },
  {
    title: "PesticideNext — AgriChem Guide",
    subtitle: "DAE pesticide catalogue and safe-use reference",
    description: "বালাইনাশক অনুসন্ধান, MoA রোটেশন, ট্যাংক-মিশ্রণ যাচাই, PPE ও নিরাপদ ব্যবহারের রেফারেন্স।",
    site: "https://pest-next.krishiai.live/",
    repo: "https://github.com/moniruzjaman/AgriChem-Guide-Pest-Control-Database",
    image: null,
    icon: "🧪",
    badge: "Live app"
  },
  {
    title: "FRG 2024 — Fertilizer Guide",
    subtitle: "BARC fertilizer recommendation handbook",
    description: "সার সুপারিশমালা ২০২৪-এর অনুসন্ধানযোগ্য ও মোবাইল-উপযোগী রেফারেন্স।",
    site: "https://moniruzjaman.github.io/fertilizer-handbook-2024/",
    repo: "https://github.com/moniruzjaman/fertilizer-handbook-2024",
    image: "https://moniruzjaman.github.io/fertilizer-handbook-2024/og/og-1200x630.png",
    icon: "🌱",
    badge: "GitHub Pages"
  },
  {
    title: "বালাইনাশক আইন, ২০১৮ — ফিল্ড গাইড",
    subtitle: "বাংলাদেশের বালাইনাশক আইন ও খুচরা বিক্রেতা সহায়িকা",
    description: "আইনভিত্তিক তথ্য ও মাঠপর্যায়ে দ্রুত রেফারেন্সের জন্য ডিজিটাল গাইড।",
    site: "https://pesticideact2018.vercel.app/",
    repo: "https://github.com/moniruzjaman/pesticide_act_2018",
    image: "https://raw.githubusercontent.com/moniruzjaman/pesticide_act_2018/main/public/og-image.png",
    icon: "⚖️",
    badge: "Live app"
  },
  {
    title: "সার সুপারিশমালা হ্যান্ডবই ২০২৪",
    subtitle: "BARC FRG-2024 Bengali e-book",
    description: "মূল Fertilizer Recommendation Guide-এর বাংলা ই-বুক সংস্করণ।",
    site: "https://moniruzjaman.github.io/frg-2024-ebook/",
    repo: "https://github.com/moniruzjaman/frg-2024-ebook",
    image: "https://moniruzjaman.github.io/frg-2024-ebook/og-image.jpg?v=3",
    icon: "📗",
    badge: "GitHub Pages"
  }
];

function GuidePreview({ src, icon, title }: { src: string | null; icon: string; title: string }) {
  const [failed, setFailed] = useState(!src);
  return (
    <div className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-green-50 to-emerald-100 dark:from-green-950 dark:to-emerald-900">
      {!failed && src ? <img src={src} alt={title + " cover"} loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} /> : <span className="text-4xl">{icon}</span>}
    </div>
  );
}

export default function GitHubGuides() {
  return (
    <section className="mt-7 border-t border-gray-200 pt-6 dark:border-gray-700">
      <div className="mb-4">
        <p className="text-[10px] font-bold tracking-[0.18em] text-green-700 dark:text-green-400">GITHUB GUIDES & FIELD REFERENCES</p>
        <h2 className="mt-1 text-lg font-extrabold text-gray-900 dark:text-gray-100">গাইড ও রেফারেন্স লাইব্রেরি</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">GitHub-এ সংরক্ষিত গাইড, ই-বুক ও লাইভ রেফারেন্স—পড়ুন, অনুশীলন করুন এবং প্রয়োজনে মূল repository দেখুন।</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GUIDES.map((guide) => (
          <article key={guide.repo} className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <GuidePreview src={guide.image} icon={guide.icon} title={guide.title} />
            <div className="mt-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">{guide.title}</h3>
              <span className="shrink-0 rounded-full bg-green-100 px-2 py-1 text-[9px] font-bold text-green-800 dark:bg-green-900/40 dark:text-green-300">{guide.badge}</span>
            </div>
            <p className="mt-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400">{guide.subtitle}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-gray-600 dark:text-gray-400">{guide.description}</p>
            <div className="mt-3 flex gap-3 border-t border-gray-100 pt-2.5 dark:border-gray-800">
              <a href={guide.site} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-green-700 no-underline hover:underline dark:text-green-400">গাইড খুলুন ↗</a>
              <a href={guide.repo} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-gray-500 no-underline hover:underline dark:text-gray-400">GitHub repository ↗</a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
