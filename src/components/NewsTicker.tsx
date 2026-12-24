/**
 * NewsTicker — Horizontal scrolling agriculture news with datetime & live indicator
 * Fetches from /api/news and displays headlines in a smooth infinite scroll.
 * Animation is defined in globals.css for reliability across Next.js versions.
 */

"use client";

import { useState, useEffect, useCallback } from "react";

interface NewsItem {
  title: string;
  source?: string;
  date?: string;
  extractionTime?: string;
  credibility?: string;
}

export default function NewsTicker() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  const fetchNews = useCallback(async () => {
    try {
      const res = await fetch("/api/news");
      if (!res.ok) return;
      const data = await res.json();

      const headlines: NewsItem[] = [];
      const buckets = [
        data?.headlines,
        data?.englishHeadlines,
        data?.govHeadlines,
        data?.intlHeadlines,
      ];
      for (const items of buckets) {
        if (!Array.isArray(items)) continue;
        for (const item of items.slice(0, 5)) {
          if (item?.title) {
            headlines.push({
              title: item.title,
              source: item.source,
              date: item.pubDate || item.date || item.publishedAt,
              extractionTime: item.extractionTime,
              credibility: item.credibility,
            });
          }
        }
      }
      if (headlines.length > 0) setNews(headlines);
    } catch {
      // silently fail
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchNews();
    const interval = setInterval(fetchNews, 30 * 60 * 1000); // refresh every 30 min
    return () => clearInterval(interval);
  }, [fetchNews]);

  // Don't render anything until we have news or have tried loading
  if (!loaded || news.length === 0) return null;

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("bn-BD", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  // Duplicate items for seamless loop
  const displayItems = [...news, ...news];
  // Duration scales with content length
  const duration = Math.max(30, news.length * 8);

  return (
    <div className="w-full bg-gradient-to-r from-[#0b6623] to-[#1b8a3e] overflow-hidden relative">
      {/* Label with LIVE indicator */}
      <div className="absolute left-0 top-0 bottom-0 z-10 bg-[#0b6623] px-3 flex items-center gap-1.5 border-r border-white/20">
        <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse-dot flex-shrink-0" />
        <span className="text-[10px] font-bold text-white whitespace-nowrap">
          লাইভ
        </span>
      </div>

      {/* Scrolling container */}
      <div className="pl-[62px] overflow-hidden">
        <div
          className="ticker-track flex items-center py-2 whitespace-nowrap"
          style={{ animationDuration: `${duration}s` }}
        >
          {displayItems.map((item, i) => (
            <span key={i} className="inline-flex items-center gap-2 mx-4">
              {item.date && (
                <span className="text-[9px] text-white/50 font-medium">
                  {formatDate(item.date)}
                </span>
              )}
              <span className="text-[11px] text-white/90 font-medium">
                {item.title}
              </span>
              {item.source && (
                <span className="text-[8px] bg-white/15 text-white/70 px-1.5 py-0.5 rounded-full">
                  {item.source}
                </span>
              )}
              {item.credibility && (
                <span className="text-[8px] bg-white/10 text-white/60 px-1.5 py-0.5 rounded-full">
                  {item.credibility}
                </span>
              )}
              {item.extractionTime && (
                <span className="text-[8px] text-white/50">
                  সংগ্রহ {formatDate(item.extractionTime)}
                </span>
              )}
              <span className="text-white/30 mx-1">•</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
