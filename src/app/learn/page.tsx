"use client";

import { useState } from "react";
import { CABI_MEDIA_RESOURCES, CABI_PRACTICE_GAMES, LEARN_CATEGORIES, LEARN_MODULES, LEARN_WORKFLOW_STEPS, type LearnCategory } from "@/lib/cabiLearnData";

// ── Quiz Questions ────────────────────────────────────────────────────────────
const QUIZ_QUESTIONS = [
  {
    id: 1,
    question: "বাংলাদেশে সবচেয়ে বেশি উৎপাদিত ফসল কোনটি?",
    options: ["গম", "ধান", "পাট", "আখ"],
    correctIndex: 1,
    explanation: "বাংলাদেশে ধান সবচেয়ে বেশি উৎপাদিত প্রধান খাদ্য ফসল। বাংলাদেশের মোট আবাদি জমির প্রায় ৭৫% এ ধান চাষ হয়।",
  },
  {
    id: 2,
    question: "মাটির pH মান কত হলে তা উর্বর বলে ধরা হয়?",
    options: ["৩.০ - ৪.০", "৫.০ - ৬.০", "৬.৫ - ৭.৫", "৮.৫ - ৯.০"],
    correctIndex: 2,
    explanation: "৬.৫ থেকে ৭.৫ pH মানের মাটি সবচেয়ে উর্বর হিসেবে বিবেচিত হয়। এই মাত্রায় বেশিরভাগ পুষ্টি উপাদান সহজে গ্রহণযোগ্য থাকে।",
  },
  {
    id: 3,
    question: "BRRI এর পূর্ণরূপ কী?",
    options: [
      "Bangladesh Rice Research Institute",
      "Bangladesh Rural Research Institute",
      "Bangladesh Regional Research Institute",
      "Bangladesh Resource Research Institute",
    ],
    correctIndex: 0,
    explanation: "BRRI এর পূর্ণরূপ Bangladesh Rice Research Institute। এটি বাংলাদেশে ধান গবেষণার প্রধান প্রতিষ্ঠান।",
  },
  {
    id: 4,
    question: "ধানের ব্লাস্ট রোগ কোন ঋতুতে বেশি হয়?",
    options: ["গ্রীষ্মকালে", "বর্ষাকালে", "শীতকালে", "বসন্তকালে"],
    correctIndex: 2,
    explanation: "শীতকালে কম তাপমাত্রা ও উচ্চ আর্দ্রতার কারণে ধানের ব্লাস্ট রোগ বেশি হয়। বিশেষ করে নভেম্বর-জানুয়ারি মাসে এ রোগের প্রাদুর্ভাব দেখা যায়।",
  },
  {
    id: 5,
    question: "বাংলাদেশে সবচেয়ে বেশি চাষ হওয়া ধানের জাত কোন মৌসুমের?",
    options: ["আউশ", "আমন", "বোরো", "কাচরি"],
    correctIndex: 2,
    explanation: "বাংলাদেশে বোরো মৌসুমের ধান সবচেয়ে বেশি উৎপাদিত হয়। বোরো ধান শীতকালে চাষ হয় এবং সেচ নিয়ন্ত্রিত পরিবেশে ফলন বেশি পাওয়া যায়।",
  },
  {
    id: 6,
    question: "ধানের জমিতে ইউরিয়া সার কোন সময়ে প্রয়োগ করা উচিত?",
    options: ["শুধু রোপণের সময়", "রোপণের ২১-২৫ দিন পর ও কালি ফুটার সময়", "ফসল কাটার আগে", "যেকোনো সময়"],
    correctIndex: 1,
    explanation: "ইউরিয়া সার দুই বা তিন কিস্তে প্রয়োগ করা উচিত — রোপণের ২১-২৫ দিন পর (মাঝে কিস্ত) এবং কালি ফুটার সময় (শেষ কিস্ত)। এতে সারের ব্যবহার দক্ষ হয়।",
  },
  {
    id: 7,
    question: "বাংলাদেশে সেচের প্রধান উৎস কী?",
    options: ["নদীর পানি", "ভূ-গর্ভস্থ পানি", "বৃষ্টির পানি", "পুকুরের পানি"],
    correctIndex: 1,
    explanation: "বাংলাদেশে সেচের প্রধান উৎস ভূ-গর্ভস্থ পানি। বোরো মৌসুমে গভীর ও অগভীর নলকূপ থেকে সেচ দেওয়া হয়। তবে ভূ-গর্ভস্থ পানির মাত্রা কমছে যা উদ্বেগজনক।",
  },
  {
    id: 8,
    question: "পাটের সবচেয়ে ক্ষতিকারক পোকা কোনটি?",
    options: ["মাজরা", "সেমিলুপার", "গাছফড়িং", "মাকড়"],
    correctIndex: 1,
    explanation: "পাটের সবচেয়ে ক্ষতিকারক পোকা হলো সেমিলুপার। এটি পাটের পাতা খেয়ে ফসলের ব্যাপক ক্ষতি করে। সময়মতো পোকানাশক প্রয়োগ ও আলোর ফাঁদ ব্যবহার করে দমন করা যায়।",
  },
  {
    id: 9,
    question: "বাংলাদেশে রবি মৌসুম কোন মাসগুলোতে পড়ে?",
    options: ["জানুয়ারি-মে", "নভেম্বর-ফেব্রুয়ারি", "জুন-সেপ্টেম্বর", "মার্চ-জুন"],
    correctIndex: 1,
    explanation: "বাংলাদেশে রবি মৌসুম নভেম্বর থেকে ফেব্রুয়ারি পর্যন্ত চলে। এ সময়ে শীতকালীন ফসল যেমন গম, সরিষা, আলু, পেঁয়াজ ইত্যাদি চাষ করা হয়।",
  },
  {
    id: 10,
    question: "বাংলাদেশের কোন মাটি ধান চাষের জন্য সবচেয়ে উপযোগী?",
    options: ["বেলে মাটি", "পলি মাটি", "দোআশ মাটি", "পাথরে মাটি"],
    correctIndex: 1,
    explanation: "পলি মাটি ধান চাষের জন্য সবচেয়ে উপযোগী। এই মাটিতে পানি ধারণ ক্ষমতা বেশি থাকে এবং পুষ্টি উপাদান সমৃদ্ধ। বাংলাদেশের বেশিরভাগ ধান ক্ষেত পলি মাটিতে অবস্থিত।",
  },
];

// ── Seasonal Tips ────────────────────────────────────────────────────────────
const SEASONAL_TIPS: Record<number, { season: string; tips: string[]; icon: string; color: string }> = {
  1: {
    season: "শীত",
    icon: "❄️",
    color: "#3b82f6",
    tips: [
      "শীতকালীন সবজি যেমন ফুলকপি, বাঁধাকপি, টমেটো রোপণের সময়",
      "সেচ ব্যবস্থা ঠিক রাখুন, শীতে পানি কম লাগে",
      "রোগবালাই প্রতিরোধে সময়মতো কীটনাশক প্রয়োগ করুন",
      "ধানের ব্লাস্ট রোগ প্রতিরোধে সতর্ক থাকুন",
    ],
  },
  2: {
    season: "শীত",
    icon: "❄️",
    color: "#3b82f6",
    tips: [
      "বোরো ধানের বীজতলা তৈরি শুরু করুন",
      "সবজির জমিতে পরিচর্যা চালিয়ে যান",
      "শীতের শেষে ফসল কাটার প্রস্তুতি নিন",
      "মাটির আর্দ্রতা ঠিক রাখতে পাতুড়ে সেচ দিন",
    ],
  },
  3: {
    season: "বসন্ত",
    icon: "🌸",
    color: "#ec4899",
    tips: [
      "বোরো ধান রোপণের উপযুক্ত সময়",
      "সবজি ফসল সংগ্রহের মৌসুম",
      "নতুন মৌসুমের জন্য জমি তৈরি শুরু করুন",
      "গম ফসলের পরিচর্যা করুন",
    ],
  },
  4: {
    season: "বসন্ত",
    icon: "🌸",
    color: "#ec4899",
    tips: [
      "বোরো ধানের সার প্রয়োগ ও সেচ ব্যবস্থা নিশ্চিত করুন",
      "ফলগাছে যত্ন নিন, পোকামাকড় দমন করুন",
      "বর্ষা মৌসুমের জন্য বীজ সংগ্রহ করুন",
      "জমির উর্বরতা বাড়াতে সবুজ সার প্রয়োগ করুন",
    ],
  },
  5: {
    season: "গ্রীষ্ম",
    icon: "☀️",
    color: "#f59e0b",
    tips: [
      "বোরো ধান কাটার সময় — সময়মতো ফসল কাটুন",
      "ঝড়-বৃষ্টির আগে ফসল সুরক্ষিত রাখুন",
      "আউশ ধানের বীজ বপন শুরু করুন",
      "গরমে পানি সংরক্ষণ ব্যবস্থা নিন",
    ],
  },
  6: {
    season: "বর্ষা",
    icon: "🌧️",
    color: "#06b6d4",
    tips: [
      "আউশ ধান রোপণের সময়",
      "পানি নিষ্কাশন ব্যবস্থা ঠিক রাখুন",
      "জলাবদ্ধতা এড়াতে নর্দমা পরিষ্কার রাখুন",
      "বন্যার আগে ফসল সুরক্ষার ব্যবস্থা নিন",
    ],
  },
  7: {
    season: "বর্ষা",
    icon: "🌧️",
    color: "#06b6d4",
    tips: [
      "আমন ধানের পরিচর্যা করুন",
      "বন্যার পর জমি পুনরুদ্ধার করুন",
      "সার প্রয়োগের সঠিক সময় নির্ণয় করুন",
      "পানিবাহিত রোগ প্রতিরোধে সতর্ক থাকুন",
    ],
  },
  8: {
    season: "বর্ষা",
    icon: "🌧️",
    color: "#06b6d4",
    tips: [
      "আমন ধানে সার প্রয়োগ চালিয়ে যান",
      "পানি জমার সমস্যা হলে দ্রুত নিষ্কাশন করুন",
      "শীতকালীন সবজির বীজ সংগ্রহ শুরু করুন",
      "ফলগাছে পরিচর্যা অব্যাহত রাখুন",
    ],
  },
  9: {
    season: "শরৎ",
    icon: "🍂",
    color: "#f97316",
    tips: [
      "আমন ধান কাটার প্রস্তুতি নিন",
      "শীতকালীন সবজির জমি তৈরি শুরু করুন",
      "মাটি পরীক্ষা করে সারের মাত্রা নির্ধারণ করুন",
      "বীজতলা তৈরির প্রস্তুতি নিন",
    ],
  },
  10: {
    season: "শরৎ",
    icon: "🍂",
    color: "#f97316",
    tips: [
      "আমন ধান কাটার সময় — সময়মতো ফসল কাটুন",
      "শীতকালীন সবজি রোপণ শুরু করুন",
      "জমিতে জৈব সার প্রয়োগ করুন",
      "ফসলের অবশিষ্টাংশ মাটিতে মিশিয়ে দিন",
    ],
  },
  11: {
    season: "শীত",
    icon: "❄️",
    color: "#3b82f6",
    tips: [
      "শীতকালীন সবজি রোপণের প্রধান মৌসুম",
      "ফুলকপি, বাঁধাকপি, টমেটো চাষ শুরু করুন",
      "ধানের ব্লাস্ট রোগের লক্ষণ দেখলে দ্রুত ব্যবস্থা নিন",
      "শীতে পোকামাকড় কম থাকে — কীটনাশক কম লাগবে",
    ],
  },
  12: {
    season: "শীত",
    icon: "❄️",
    color: "#3b82f6",
    tips: [
      "সবজি ফসলের পরিচর্যা চালিয়ে যান",
      "বোরো ধানের জন্য বীজতলা প্রস্তুত করুন",
      "গম চাষের জমি তৈরি করুন",
      "মাটির আর্দ্রতা বজায় রাখতে সেচ দিন",
    ],
  },
};

// ── Bangla Month Names ────────────────────────────────────────────────────────
const BANGLA_MONTHS = [
  "বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন",
  "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র",
];

// ── Main Component ────────────────────────────────────────────────────────────
export default function LearnPage() {
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<Record<number, boolean>>({});
  const [currentMonth] = useState(() => new Date().getMonth() + 1);
  const [learnCategory, setLearnCategory] = useState<LearnCategory | "all">("all");
  const [openModuleId, setOpenModuleId] = useState<string | null>(null);
  const [openWorkflowStep, setOpenWorkflowStep] = useState<string | null>("image");
  const visibleModules = learnCategory === "all"
    ? LEARN_MODULES
    : LEARN_MODULES.filter((m) => m.category === learnCategory);

  // Seasonal tips for current month
  const currentTips = SEASONAL_TIPS[currentMonth] || SEASONAL_TIPS[1];
  const banglaMonth = BANGLA_MONTHS[currentMonth - 1] || "";

  // Quiz answer handler
  const handleQuizAnswer = (questionId: number, optionIndex: number) => {
    if (quizSubmitted[questionId]) return;
    setQuizAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
    setQuizSubmitted((prev) => ({ ...prev, [questionId]: true }));
  };

  // Calculate quiz score
  const totalAnswered = Object.keys(quizSubmitted).length;
  const totalCorrect = QUIZ_QUESTIONS.filter(
    (q) => quizAnswers[q.id] === q.correctIndex
  ).length;

  return (
    <div className="bg-white dark:bg-gray-900 min-h-screen">
      {/* ═══ HEADER ═══════════════════════════════════════════════════════════ */}
      <div
        className="relative px-4 pt-5 pb-7"
        style={{
          background: "linear-gradient(135deg,#1b4332,#2d6a4f)",
        }}
      >
        <div className="absolute -bottom-px left-0 right-0 h-5 bg-white dark:bg-gray-900 rounded-t-[20px]" />
        <div className="text-[11px] text-white/50 tracking-widest font-bold mb-2">
          KRISHI AI
        </div>
        <h1 className="text-[22px] font-bold text-white mb-1">
          📚 শিক্ষা কেন্দ্র
        </h1>
        <p className="text-xs text-white/70">
          কৃষি টিপস, কুইজ ও জ্ঞান ভাণ্ডার
        </p>
      </div>

      <div className="px-4 pt-5 pb-24">
        {/* ═══ CABI LEARN MODULES ════════════════════════════════════════════════ */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-1 h-5 rounded-full bg-green-600" />
            <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
              CABI শিক্ষা মডিউল
            </div>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3 ml-3">
            বর্জন প্রোটোকল, IPM ও ফসলভিত্তিক ব্যবস্থাপনা — মাঠে ব্যবহারযোগ্য সংক্ষিপ্ত পাঠ।
          </p>
          <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3">
            <button
              type="button"
              onClick={() => setLearnCategory("all")}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                learnCategory === "all"
                  ? "bg-green-700 text-white border-green-700"
                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600"
              }`}
            >
              সব
            </button>
            {LEARN_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setLearnCategory(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  learnCategory === cat.id
                    ? "bg-green-700 text-white border-green-700"
                    : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600"
                }`}
              >
                {cat.labelBn}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2.5">
            {visibleModules.map((mod) => {
              const open = openModuleId === mod.id;
              return (
                <div
                  key={mod.id}
                  className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenModuleId(open ? null : mod.id)}
                    className="w-full text-left px-4 py-3 flex items-start gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-bold text-gray-900 dark:text-gray-100">
                        {mod.titleBn}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                        {mod.summaryBn}
                      </div>
                      <div className="text-[10px] text-green-700 dark:text-green-400 mt-1">
                        {mod.durationMin} মিনিট · {mod.source}
                      </div>
                    </div>
                    <span className="text-[10px] text-gray-400 mt-1">{open ? "▲" : "▼"}</span>
                  </button>
                  {open && (
                    <ul className="px-4 pb-4 space-y-1.5">
                      {mod.bodyBn.map((line, i) => (
                        <li key={i} className="text-[12px] text-gray-700 dark:text-gray-300 leading-relaxed flex gap-2">
                          <span className="text-green-600 font-bold shrink-0">{i + 1}.</span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ═══ PRECISE CABI FIELD DIAGNOSIS WORKFLOW ═════════════════════════ */} 
        <section className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-5 rounded-full bg-sky-600" />
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">CABI মাঠ-নির্ণয়: ৫টি ধাপ</h2>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3 ml-3">
            ওয়েব নির্ণয় ফর্মের ধাপগুলো শেখার জন্য সাজানো। ছবি ও আবহাওয়া ঐচ্ছিক; ফসল নির্বাচন ও লক্ষণ প্রধান।
          </p>
          <div className="space-y-2">
            {LEARN_WORKFLOW_STEPS.map((step) => {
              const open = openWorkflowStep === step.id;
              return (
                <article key={step.id} className="overflow-hidden rounded-xl border border-sky-100 dark:border-sky-900 bg-white dark:bg-gray-800">
                  <button type="button" onClick={() => setOpenWorkflowStep(open ? null : step.id)} className="w-full px-4 py-3 text-left">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] font-bold text-gray-900 dark:text-gray-100">{step.titleBn}</span>
                      <span className="text-xs text-sky-700 dark:text-sky-300">{open ? "−" : "+"}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-gray-600 dark:text-gray-300">{step.summaryBn}</p>
                  </button>
                  {open && <ul className="px-4 pb-3 space-y-1.5">
                    {step.pointsBn.map((point, index) => <li key={index} className="flex gap-2 text-[11px] leading-relaxed text-gray-700 dark:text-gray-300"><span className="font-bold text-sky-600">{index + 1}.</span><span>{point}</span></li>)}
                  </ul>}
                </article>
              );
            })}
          </div>
        </section>

        {/* ═══ CABI AUDIO-VISUAL LIBRARY ═════════════════════════════════════ */}
        <section className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-5 rounded-full bg-amber-500" />
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">ভিডিও, স্লাইড, ম্যানুয়াল ও অডিও</h2>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3 ml-3">CABI Plant Detective-এর বিদ্যমান শিক্ষাসামগ্রী; মূল ফাইল Google Drive-এ খোলে।</p>
          <div className="space-y-3">
            <div>
              <h3 className="mb-2 text-[12px] font-bold text-gray-800 dark:text-gray-200">🎬 ভিডিও গাইড</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CABI_MEDIA_RESOURCES.videos.map((item) => (
                  <a key={item.id} href={`https://drive.google.com/file/d/${item.id}/preview`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 hover:border-amber-400">
                    <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">{item.category}</div>
                    <div className="mt-1 text-[12px] font-bold text-gray-900 dark:text-gray-100">{item.title}</div>
                    <div className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">{item.desc}</div>
                  </a>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-[12px] font-bold text-gray-800 dark:text-gray-200">📊 স্লাইড ও পাঠ্যসামগ্রী</h3>
              <div className="grid grid-cols-2 gap-2">
                {[...CABI_MEDIA_RESOURCES.slides, ...CABI_MEDIA_RESOURCES.readings].map((item) => (
                  <a key={item.id} href={`https://drive.google.com/file/d/${item.id}/preview`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 text-[11px] font-semibold text-gray-800 dark:text-gray-200">{item.title} ↗</a>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-[12px] font-bold text-gray-800 dark:text-gray-200">🎧 অডিও পাঠ</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CABI_MEDIA_RESOURCES.audio.map((item) => (
                  <a key={item.id} href={`https://drive.google.com/file/d/${item.id}/preview`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 text-[11px] font-semibold text-gray-800 dark:text-gray-200">{item.title} ↗</a>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ═══ CABI PRACTICE GAMES ═══════════════════════════════════════════ */}
        <section className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-5 rounded-full bg-violet-600" />
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">🎮 হাতে-কলমে অনুশীলন</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CABI_PRACTICE_GAMES.map((game) => (
              <a key={game.id} href="https://cabi.krishiai.live/?tab=learn&pillar=practice" target="_blank" rel="noopener noreferrer" className="rounded-xl border border-violet-100 dark:border-violet-900 bg-violet-50/50 dark:bg-violet-950/20 p-3">
                <div className="text-[12px] font-bold text-gray-900 dark:text-gray-100">{game.title} <span className="font-normal text-gray-500">({game.en})</span></div>
                <p className="mt-1 text-[10px] text-gray-600 dark:text-gray-300">{game.desc}</p>
                <div className="mt-2 text-[10px] font-semibold text-violet-700 dark:text-violet-300">{game.duration} · CABI-তে অনুশীলন করুন ↗</div>
              </a>
            ))}
          </div>
        </section>

        {/* ═══ SEASONAL TIPS ══════════════════════════════════════════════════ */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <div
              className="w-1 h-5 rounded-full"
              style={{ background: currentTips.color }}
            />
            <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
              🌱 কৃষি টিপস — {banglaMonth} মাস
            </div>
          </div>

          <div
            className="rounded-2xl border p-4"
            style={{
              borderColor: currentTips.color + "30",
              background: currentTips.color + "08",
            }}
          >
            {/* Season badge */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xl">{currentTips.icon}</span>
              <span
                className="text-xs font-bold px-3 py-1 rounded-full text-white"
                style={{ background: currentTips.color }}
              >
                {currentTips.season} মৌসুম
              </span>
              <span className="text-[11px] text-gray-500 dark:text-gray-400 ml-auto">
                আজকের টিপস
              </span>
            </div>

            {/* Tips list */}
            <div className="flex flex-col gap-2.5">
              {currentTips.tips.map((tip, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2.5 bg-white/80 dark:bg-gray-800/80 rounded-xl p-3 border border-gray-100 dark:border-gray-700"
                >
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                    style={{ background: currentTips.color }}
                  >
                    {i + 1}
                  </div>
                  <div className="text-[12px] text-gray-700 dark:text-gray-300 leading-relaxed">
                    {tip}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ═══ QUIZ SECTION ═══════════════════════════════════════════════════ */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-1 h-5 rounded-full bg-amber-500" />
            <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
              🧠 কুইজ — কৃষি জ্ঞান যাচাই
            </div>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-4 ml-3">
            আপনার কৃষি জ্ঞান পরীক্ষা করুন!
          </p>

          {/* Score display */}
          {totalAnswered > 0 && (
            <div className="mb-4 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 border border-green-200 dark:border-green-800 rounded-xl p-3 flex items-center gap-3">
              <div className="text-2xl">
                {totalCorrect === totalAnswered ? "🏆" : totalCorrect > totalAnswered / 2 ? "👍" : "📖"}
              </div>
              <div>
                <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  স্কোর: {totalCorrect}/{totalAnswered}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400">
                  {totalCorrect === totalAnswered
                    ? "অসাধারণ! সব উত্তর সঠিক!"
                    : totalCorrect > totalAnswered / 2
                    ? "ভালো! আরও শিখুন এবং আবার চেষ্টা করুন।"
                    : "আরও পড়ুন এবং জ্ঞান বাড়ান।"}
                </div>
              </div>
              <div className="ml-auto">
                <div className="text-lg font-extrabold text-green-600">
                  {Math.round((totalCorrect / totalAnswered) * 100)}%
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-4">
            {QUIZ_QUESTIONS.map((q, qi) => {
              const isAnswered = quizSubmitted[q.id];
              const selectedAnswer = quizAnswers[q.id];
              const isCorrect = selectedAnswer === q.correctIndex;

              return (
                <div
                  key={q.id}
                  className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-4 card-shadow"
                >
                  {/* Question number & text */}
                  <div className="flex items-start gap-2.5 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center text-amber-700 dark:text-amber-400 text-xs font-bold shrink-0">
                      {qi + 1}
                    </div>
                    <div className="text-[13px] font-bold text-gray-900 dark:text-gray-100 leading-snug">
                      {q.question}
                    </div>
                  </div>

                  {/* Options */}
                  <div className="flex flex-col gap-2 ml-[38px]">
                    {q.options.map((option, oi) => {
                      const isThisSelected = selectedAnswer === oi;
                      const isThisCorrect = oi === q.correctIndex;

                      let optionStyle = "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300";
                      if (isAnswered) {
                        if (isThisCorrect) {
                          optionStyle = "bg-green-50 dark:bg-green-900/20 border-green-400 text-green-800 dark:text-green-300";
                        } else if (isThisSelected && !isCorrect) {
                          optionStyle = "bg-red-50 dark:bg-red-900/20 border-red-400 text-red-700 dark:text-red-300";
                        } else {
                          optionStyle = "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500";
                        }
                      } else if (isThisSelected) {
                        optionStyle = "bg-amber-50 dark:bg-amber-900/20 border-amber-400 text-amber-800 dark:text-amber-300";
                      }

                      return (
                        <button
                          key={oi}
                          onClick={() => handleQuizAnswer(q.id, oi)}
                          disabled={isAnswered}
                          className={`text-left px-3.5 py-2.5 rounded-xl border text-[12px] font-medium transition-all ${optionStyle} ${
                            isAnswered ? "cursor-default" : "cursor-pointer hover:border-amber-300 active:scale-[0.98]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold opacity-60">
                              {String.fromCharCode(2437 + oi)}
                            </span>
                            <span>{option}</span>
                            {isAnswered && isThisCorrect && (
                              <span className="ml-auto text-green-600 text-sm">✓</span>
                            )}
                            {isAnswered && isThisSelected && !isCorrect && (
                              <span className="ml-auto text-red-500 text-sm">✗</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Explanation */}
                  {isAnswered && (
                    <div
                      className={`mt-3 ml-[38px] p-3 rounded-xl text-[11px] leading-relaxed ${
                        isCorrect
                          ? "bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300 border border-green-200 dark:border-green-800"
                          : "bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                      }`}
                    >
                      <div className="font-bold mb-1">
                        {isCorrect ? "✅ সঠিক!" : "❌ ভুল উত্তর"}
                      </div>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
