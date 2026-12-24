import { afterEach, describe, expect, it, vi } from "vitest";
import { checkModelAllowed, guardModel, paidModelsAllowed } from "./free-only";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("checkModelAllowed", () => {
  it("refuses any OpenRouter model without the ':free' suffix", () => {
    expect(checkModelAllowed("openrouter", "nvidia/nemotron-3.5-super-vl:free").allowed).toBe(true);
    const paid = checkModelAllowed("openrouter", "nvidia/nemotron-3.5-super-vl");
    expect(paid.allowed).toBe(false);
    expect(paid.reason).toMatch(/:free/);
    // The old default that shipped in this repo — a paid preview — must be refused.
    expect(checkModelAllowed("openrouter", "google/gemini-3.5-flash-preview-05-20").allowed).toBe(false);
  });

  it("refuses Gemini models that are not on the free tier", () => {
    expect(checkModelAllowed("gemini", "gemini-3.5-flash").allowed).toBe(true);
    expect(checkModelAllowed("gemini", "gemini-3.5-flash-lite").allowed).toBe(true);
    expect(checkModelAllowed("gemini", "gemini-3.8-flash").allowed).toBe(true);
    expect(checkModelAllowed("gemini", "gemini-3.5-pro").allowed).toBe(false);
    expect(checkModelAllowed("gemini", "gemini-4-argon").allowed).toBe(false);
    expect(checkModelAllowed("gemini", "imagen-4").allowed).toBe(false);
    expect(checkModelAllowed("gemini", "veo-3").allowed).toBe(false);
  });

  it("refuses Cloudflare frontier models that sit outside the free neuron pool", () => {
    expect(checkModelAllowed("cloudflare", "@cf/meta/llama-3.2-11b-vision-instruct").allowed).toBe(true);
    expect(checkModelAllowed("cloudflare", "@cf/qwen/qwen3.8-27b").allowed).toBe(true);
    expect(checkModelAllowed("cloudflare", "@cf/zai-org/glm-5.3").allowed).toBe(false);
    expect(checkModelAllowed("cloudflare", "@cf/deepseek-ai/deepseek-v4").allowed).toBe(false);
  });

  it("rejects empty model ids and unknown providers", () => {
    expect(checkModelAllowed("gemini", "").allowed).toBe(false);
    // @ts-expect-error deliberately invalid provider
    expect(checkModelAllowed("mystery", "model").allowed).toBe(false);
  });

  it("lets the operator opt into paid models explicitly", () => {
    vi.stubEnv("AI_ALLOW_PAID", "true");
    expect(paidModelsAllowed()).toBe(true);
    expect(checkModelAllowed("openrouter", "anthropic/claude-sonnet-4").allowed).toBe(true);
    expect(checkModelAllowed("gemini", "gemini-3.5-pro").allowed).toBe(true);
  });
});

describe("guardModel", () => {
  it("returns the model when it is free", () => {
    expect(guardModel("openrouter", "qwen/qwen3.8-27b:free", "test")).toBe("qwen/qwen3.8-27b:free");
  });

  it("returns null and warns instead of letting a paid call through", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(guardModel("openrouter", "qwen/qwen3.8-27b", "diagnose")).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("not free"));
    warn.mockRestore();
  });
});
