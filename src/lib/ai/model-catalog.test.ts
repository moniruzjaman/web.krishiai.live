import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  peekModelCatalog,
  pickFreeOpenRouterVisionModels,
  refreshModelCatalog,
  resetModelCatalog,
} from "./model-catalog";

const ROUTER_MODELS = {
  data: [
    {
      id: "nvidia/nemotron-3.5-super-vl:free",
      context_length: 1_000_000,
      created: 1_760_000_000,
      pricing: { prompt: "0", completion: "0" },
      architecture: { input_modalities: ["text", "image"] },
    },
    {
      // Free but text-only — must not be offered as a vision rung.
      id: "nvidia/nemotron-3-ultra-550b-a55b:free",
      context_length: 1_000_000,
      created: 1_760_000_000,
      pricing: { prompt: "0", completion: "0" },
      architecture: { input_modalities: ["text"] },
    },
    {
      // Reads images but costs money — must be refused.
      id: "anthropic/claude-sonnet-4",
      context_length: 200_000,
      created: 1_760_000_000,
      pricing: { prompt: "0.000003", completion: "0.000015" },
      architecture: { input_modalities: ["text", "image"] },
    },
    {
      // Zero-price but no ":free" suffix (needs credit on the account).
      id: "deepseek/deepseek-v4:router",
      context_length: 128_000,
      created: 1_760_000_000,
      pricing: { prompt: "0", completion: "0" },
      architecture: { input_modalities: ["text", "image"] },
    },
    {
      id: "qwen/qwen3.8-27b:free",
      context_length: 262_144,
      created: 1_750_000_000,
      pricing: { prompt: "0", completion: "0" },
      architecture: { input_modalities: ["text", "image"] },
    },
  ],
};

describe("pickFreeOpenRouterVisionModels", () => {
  it("keeps only free models that read images", () => {
    const models = pickFreeOpenRouterVisionModels(ROUTER_MODELS);
    expect(models).toContain("nvidia/nemotron-3.5-super-vl:free");
    expect(models).toContain("qwen/qwen3.8-27b:free");
    expect(models).not.toContain("nvidia/nemotron-3-ultra-550b-a55b:free"); // text-only
    expect(models).not.toContain("anthropic/claude-sonnet-4"); // paid
    expect(models).not.toContain("deepseek/deepseek-v4:router"); // no :free suffix
  });

  it("ranks known-good vision families first, then context size", () => {
    const models = pickFreeOpenRouterVisionModels(ROUTER_MODELS);
    expect(models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
  });

  it("returns an empty list for malformed payloads", () => {
    expect(pickFreeOpenRouterVisionModels(null)).toEqual([]);
    expect(pickFreeOpenRouterVisionModels({})).toEqual([]);
  });
});

describe("refreshModelCatalog", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetModelCatalog();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetModelCatalog();
  });

  function routeFetch() {
    fetchMock.mockImplementation(async (url: string) => {
      const target = String(url);
      if (target.includes("openrouter.ai")) {
        return new Response(JSON.stringify(ROUTER_MODELS), { status: 200 });
      }
      if (target.includes("groq.com")) {
        return new Response(
          JSON.stringify({ data: [{ id: "qwen/qwen3.8-27b" }, { id: "openai/gpt-oss-20b" }] }),
          { status: 200 }
        );
      }
      if (target.includes("generativelanguage")) {
        return new Response(
          JSON.stringify({
            models: [
              { name: "models/gemini-3.5-flash", supportedGenerationMethods: ["generateContent"] },
              { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
            ],
          }),
          { status: 200 }
        );
      }
      if (target.includes("ovh.net")) {
        return new Response(
          JSON.stringify({ data: [{ id: "qwen-3-5-397b" }, { id: "qwen-2-5-vl-72b-instruct" }] }),
          { status: 200 }
        );
      }
      // Cloudflare / Z.ai: no credentials in this test → not called.
      return new Response(JSON.stringify({}), { status: 200 });
    });
  }

  it("discovers free vision models and drops retired curated IDs", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    routeFetch();

    const snapshot = await refreshModelCatalog();

    expect(snapshot.providers.openrouter.source).toBe("merged");
    expect(snapshot.providers.openrouter.models).toContain("nvidia/nemotron-3.5-super-vl:free");
    expect(snapshot.providers.gemini.models).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
    expect(snapshot.providers.groq.models).toEqual(["qwen/qwen3.8-27b", "openai/gpt-oss-20b"]);
    expect(snapshot.providers.ovh.models[0]).toBe("qwen-3-5-397b");
  });

  it("falls back to the curated list when a catalog is unreachable", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    fetchMock.mockRejectedValue(new Error("network down"));

    const snapshot = await refreshModelCatalog();
    expect(snapshot.providers.openrouter.source).toBe("curated");
    expect(snapshot.providers.openrouter.models.length).toBeGreaterThan(0);
    expect(snapshot.providers.ovh.source).toBe("curated");
    expect(snapshot.providers.gemini.note).toContain("GEMINI_API_KEY");
  });

  it("caches results for 6 hours and honours force", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    routeFetch();

    const first = await refreshModelCatalog();
    expect(peekModelCatalog()).toBe(first);

    const callsAfterFirst = fetchMock.mock.calls.length;
    await refreshModelCatalog(); // cache hit
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);

    await refreshModelCatalog(true); // force
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });
});
