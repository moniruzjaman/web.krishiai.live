import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildGeminiRequest,
  extractGeminiText,
  generateGeminiContent,
} from "./gemini";

const MODEL = "gemini-test-model";

describe("buildGeminiRequest", () => {
  it("puts the model in the URL and never a key", () => {
    const { url } = buildGeminiRequest({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      model: MODEL,
    });
    expect(url).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
    );
    expect(url).not.toMatch(/[?&]key=/);
  });

  it("omits systemInstruction when no prompt is given", () => {
    const { body } = buildGeminiRequest({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
    });
    expect(body).not.toHaveProperty("systemInstruction");
  });

  it("maps the system prompt and generation config", () => {
    const { body } = buildGeminiRequest({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      systemInstruction: "be brief",
      temperature: 0.2,
      maxTokens: 64,
    });
    expect(body.systemInstruction).toEqual({ parts: [{ text: "be brief" }] });
    expect(body.generationConfig).toEqual({ temperature: 0.2, maxOutputTokens: 64 });
  });

  it("passes inline image parts through untouched", () => {
    const contents = [
      {
        role: "user" as const,
        parts: [{ text: "what is this?" }, { inlineData: { mimeType: "image/jpeg", data: "AAA" } }],
      },
    ];
    const { body } = buildGeminiRequest({ contents });
    expect(body.contents).toEqual(contents);
  });
});

describe("extractGeminiText", () => {
  it("returns an empty string for malformed payloads", () => {
    expect(extractGeminiText(null)).toBe("");
    expect(extractGeminiText({})).toBe("");
    expect(extractGeminiText({ candidates: [{}] })).toBe("");
  });

  it("joins every part instead of dropping all but the first", () => {
    const data = {
      candidates: [{ content: { parts: [{ text: "part one" }, { text: "part two" }] } }],
    };
    expect(extractGeminiText(data)).toBe("part one\npart two");
  });
});

describe("generateGeminiContent", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const call = () =>
    generateGeminiContent({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      model: MODEL,
    });

  it("reports no_key without touching the network", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(call()).resolves.toEqual({ ok: false, reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the key as a header and returns the joined text", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "one" }, { text: "two" }] } }],
          usageMetadata: { totalTokenCount: 42 },
        }),
        { status: 200 }
      )
    );

    await expect(call()).resolves.toEqual({
      ok: true,
      text: "one\ntwo",
      tokensUsed: 42,
      model: MODEL,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain("test-key");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("surfaces non-OK HTTP responses with the provider message", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 })
    );

    await expect(call()).resolves.toEqual({
      ok: false,
      reason: "http",
      status: 429,
      message: "quota exceeded",
    });
  });

  it("refuses a paid Gemini model before spending a request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const outcome = await generateGeminiContent({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      model: "gemini-3.5-pro",
    });
    expect(outcome).toMatchObject({ ok: false, reason: "policy" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats an empty candidate list as a failure, not a blank answer", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ candidates: [] }), { status: 200 }));

    await expect(call()).resolves.toEqual({ ok: false, reason: "empty" });
  });

  it("turns network errors into a result instead of throwing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    fetchMock.mockRejectedValue(new Error("socket hang up"));

    await expect(call()).resolves.toEqual({
      ok: false,
      reason: "network",
      message: "socket hang up",
    });
  });
});
