import { describe, expect, it } from "vitest";
import { corsHeaders, ALLOWED_ORIGINS } from "./cors";

/**
 * CORS is the only thing standing between a third-party page and our AI
 * endpoints, and there were three hand-rolled copies of this logic in the
 * codebase. These tests lock the shared allowlist down.
 */
describe("corsHeaders", () => {
  const allowOrigin = (origin: string | null) => corsHeaders(origin)["Access-Control-Allow-Origin"];

  it("allows the configured apex and ecosystem origins", () => {
    for (const origin of ALLOWED_ORIGINS) {
      expect(allowOrigin(origin)).toBe(origin);
    }
  });

  it("allows any single-label subdomain of krishiai.live", () => {
    expect(allowOrigin("https://web.krishiai.live")).toBe("https://web.krishiai.live");
    expect(allowOrigin("https://anything-new.krishiai.live")).toBe("https://anything-new.krishiai.live");
  });

  it("rejects nested subdomains", () => {
    expect(allowOrigin("https://a.b.krishiai.live")).toBe("https://krishiai.live");
  });

  it("rejects lookalike domains", () => {
    expect(allowOrigin("https://krishiai.live.evil.com")).toBe("https://krishiai.live");
    expect(allowOrigin("https://evilkrishiai.live")).toBe("https://krishiai.live");
  });

  it("rejects the historical substring bypass", () => {
    // The old copies used origin.includes("localhost").
    expect(allowOrigin("https://evil.com/?x=localhost")).toBe("https://krishiai.live");
    expect(allowOrigin("https://localhost.evil.com")).toBe("https://krishiai.live");
  });

  it("allows local development over http only on loopback hosts", () => {
    expect(allowOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(allowOrigin("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    expect(allowOrigin("https://127.0.0.1.attacker.test")).toBe("https://krishiai.live");
  });

  it("requires https for krishiai.live subdomains", () => {
    expect(allowOrigin("http://web.krishiai.live")).toBe("https://krishiai.live");
  });

  it("falls back to the canonical origin when no origin header is present", () => {
    expect(allowOrigin(null)).toBe("https://krishiai.live");
  });

  it("always varies on Origin and always advertises OPTIONS", () => {
    const headers = corsHeaders("https://web.krishiai.live", ["POST"]);
    expect(headers.Vary).toBe("Origin");
    expect(headers["Access-Control-Allow-Methods"]).toContain("POST");
    expect(headers["Access-Control-Allow-Methods"]).toContain("OPTIONS");
  });
});
