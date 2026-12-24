import { describe, expect, it } from "vitest";
import { isSafeExternalUrl, sanitizeLink } from "./safe-url";
import { inlineImageErrorMessage, parseInlineImage } from "./image";

describe("isSafeExternalUrl", () => {
  it("accepts http(s) and mailto", () => {
    expect(isSafeExternalUrl("https://dae.gov.bd/news/1")).toBe(true);
    expect(isSafeExternalUrl("http://example.com")).toBe(true);
    expect(isSafeExternalUrl("mailto:support@krishiai.live")).toBe(true);
  });

  it("rejects script and data URIs", () => {
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("JavaScript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl(" javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isSafeExternalUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeExternalUrl("file:///etc/passwd")).toBe(false);
  });

  it("rejects empty and malformed input", () => {
    expect(isSafeExternalUrl("")).toBe(false);
    expect(isSafeExternalUrl(null)).toBe(false);
    expect(isSafeExternalUrl(undefined)).toBe(false);
    expect(isSafeExternalUrl("not a url")).toBe(false);
  });
});

describe("sanitizeLink", () => {
  it("returns the trimmed url when safe", () => {
    expect(sanitizeLink("  https://brri.gov.bd/x  ")).toBe("https://brri.gov.bd/x");
  });

  it("returns an empty string when unsafe", () => {
    expect(sanitizeLink("javascript:alert(1)")).toBe("");
    expect(sanitizeLink(undefined)).toBe("");
  });
});

describe("parseInlineImage", () => {
  const tinyJpeg = `data:image/jpeg;base64,${"A".repeat(64)}`;

  it("accepts a well-formed base64 image data url", () => {
    const result = parseInlineImage(tinyJpeg);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mimeType).toBe("image/jpeg");
  });

  it("rejects non-data, non-base64 and unsupported types", () => {
    expect(parseInlineImage("https://example.com/a.jpg")).toEqual({ ok: false, reason: "not_base64_data_url" });
    expect(parseInlineImage("data:image/jpeg,notbase64")).toEqual({ ok: false, reason: "not_base64_data_url" });
    expect(parseInlineImage(`data:image/gif;base64,${"A".repeat(64)}`)).toEqual({
      ok: false,
      reason: "unsupported_type",
    });
    expect(parseInlineImage("")).toEqual({ ok: false, reason: "empty" });
  });

  it("rejects oversized payloads instead of truncating them", () => {
    const huge = `data:image/jpeg;base64,${"A".repeat(900_000)}`;
    expect(parseInlineImage(huge)).toEqual({ ok: false, reason: "too_large" });
  });

  it("only ever returns the original bytes (never a slice)", () => {
    const result = parseInlineImage(tinyJpeg);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.dataUrl).toBe(tinyJpeg);
  });

  it("has a user-facing message for every rejection reason", () => {
    for (const reason of ["empty", "not_base64_data_url", "unsupported_type", "too_large"] as const) {
      expect(inlineImageErrorMessage(reason)).toBeTruthy();
    }
  });
});
