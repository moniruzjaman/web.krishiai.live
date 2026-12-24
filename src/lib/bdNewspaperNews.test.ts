import { describe, expect, it } from "vitest";
import {
  BD_NEWSPAPERS,
  extractAnchors,
  extractRssItems,
  isAgriHeadline,
  isRecent,
  makeNewsItem,
  stripTags,
} from "./bdNewspaperNews";

const paper = BD_NEWSPAPERS[0];

describe("stripTags / unescape helpers", () => {
  it("removes markup and collapses entities", () => {
    expect(stripTags("<b>ধান</b>&nbsp;চাষ")).toContain("ধান");
    expect(stripTags("<script>alert(1)</script>")).not.toContain("script");
  });
});

describe("isAgriHeadline", () => {
  it("accepts agriculture headlines in both languages", () => {
    expect(isAgriHeadline("ধান চাষে নতুন জাত উদ্ভাবন")).toBe(true);
    expect(isAgriHeadline("New rice variety released for farmers")).toBe(true);
  });

  it("rejects unrelated news", () => {
    expect(isAgriHeadline("Cricket team wins the final")).toBe(false);
  });
});

describe("isRecent", () => {
  it("keeps recent items and drops stale ones", () => {
    const now = Date.now();
    expect(isRecent(new Date(now - 3600_000).toISOString(), now)).toBe(true);
    expect(isRecent(new Date(now - 30 * 24 * 3600_000).toISOString(), now)).toBe(false);
    expect(isRecent(null, now)).toBe(true);
  });
});

describe("extractAnchors / extractRssItems", () => {
  it("extracts anchors from newspaper HTML", () => {
    const html = '<a href="/news/rice-1" datetime="2026-12-20T10:00:00Z">ধান চাষে নতুন জাত</a>';
    const anchors = extractAnchors(html);
    expect(anchors.length).toBeGreaterThan(0);
    expect(anchors[0].href).toContain("rice-1");
  });

  it("extracts RSS items", () => {
    const xml = `<rss><channel><item>
      <title>ধান চাষে লাভ</title>
      <link>https://example.com/rice</link>
      <pubDate>Mon, 22 Dec 2026 10:00:00 GMT</pubDate>
    </item></channel></rss>`;
    const items = extractRssItems(xml);
    expect(items).toHaveLength(1);
    expect(items[0].link).toBe("https://example.com/rice");
  });
});

describe("makeNewsItem link validation", () => {
  const title = "ধান চাষে নতুন জাত উদ্ভাবন করেছে BRRI";

  it("accepts a normal https article link", () => {
    const item = makeNewsItem(title, "/news/rice-1", paper, new Date().toISOString(), new Date().toISOString(), "html");
    expect(item).not.toBeNull();
    expect(item?.link.startsWith("https://")).toBe(true);
  });

  it("rejects script and data URIs from untrusted feeds", () => {
    for (const link of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox(1)",
      "",
    ]) {
      const item = makeNewsItem(title, link, paper, new Date().toISOString(), new Date().toISOString(), "html");
      expect(item).toBeNull();
    }
  });

  it("rejects non-agriculture headlines", () => {
    const item = makeNewsItem("Cricket team wins the final tonight", "/news/1", paper, null, new Date().toISOString(), "html");
    expect(item).toBeNull();
  });
});
