import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBudgets, claimBudget } from "./provider-budget";
import { checkModelAllowed } from "./free-only";
import {
  buildVisionCandidates,
  createVisionSession,
  describeVisionLadder,
  getVisionLadder,
  hasInlineImage,
  runVisionLadder,
  VisionProviderError,
  type VisionTier,
  type VisionRequest,
} from "./vision";

const BUDGET = { requestsPerMinute: 10, requestsPerDay: 10 };

function tier(overrides: Partial<VisionTier> & Pick<VisionTier, "id">): VisionTier {
  return {
    label: overrides.id,
    quality: 0.5,
    provider: "gemini",
    model: "test-model",
    budgetKey: overrides.id,
    budget: BUDGET,
    supportsImage: true,
    requires: [],
    call: async () => ({ text: "ok", tokensUsed: 0 }),
    ...overrides,
  } as VisionTier;
}

const request: VisionRequest = {
  messages: [{ role: "user", content: "ধানের পাতায় দাগ" }],
  systemPrompt: "diagnose",
  hasImage: false,
};

describe("getVisionLadder", () => {
  it("is ordered best → good and every rung is budgeted", () => {
    const ladder = getVisionLadder();
    expect(ladder.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < ladder.length; i += 1) {
      expect(ladder[i - 1].quality).toBeGreaterThanOrEqual(ladder[i].quality);
    }
    for (const rung of ladder) {
      expect(rung.budget.requestsPerDay).toBeGreaterThan(0);
      expect(rung.budget.requestsPerMinute).toBeGreaterThan(0);
      // Rungs need an env key, except keyless ones (OVHcloud anonymous access).
      if (rung.requires.length === 0) expect(rung.provider).toBe("ovh");
    }
  });

  it("starts with Gemini Flash and ends with the weakest free vision tier", () => {
    const ladder = getVisionLadder();
    expect(ladder[0].id).toBe("gemini-flash");
    expect(ladder[ladder.length - 1].id).toBe("cloudflare-llama-vision");
  });

  it("offers several independent free vision providers, including keyless OVHcloud", () => {
    const ladder = getVisionLadder();
    const ids = ladder.map((rung) => rung.id);
    expect(ids).toEqual(expect.arrayContaining(["groq-qwen-vl", "ovh-qwen-vl", "zai-glm-vision"]));
    const ovh = ladder.find((rung) => rung.id === "ovh-qwen-vl");
    expect(ovh?.requires).toEqual([]);
    expect(ovh?.supportsImage).toBe(true);
    // Groq's vision rung must accept images, unlike its text rung.
    expect(ladder.find((rung) => rung.id === "groq-qwen-vl")?.supportsImage).toBe(true);
    expect(ladder.find((rung) => rung.id === "groq-gpt-oss")?.supportsImage).toBe(false);
  });

  it("gives every OpenRouter free vision model its own rung on one shared budget", () => {
    const openRouter = getVisionLadder().filter((rung) => rung.provider === "openrouter");
    expect(openRouter.length).toBeGreaterThanOrEqual(2);
    expect(new Set(openRouter.map((rung) => rung.budgetKey))).toEqual(new Set(["openrouter"]));
  });

  it("reports configuration per rung for the dashboard", () => {
    const described = describeVisionLadder();
    expect(described).toHaveLength(getVisionLadder().length);
    expect(described.every((rung) => typeof rung.configured === "boolean")).toBe(true);
  });
});

describe("createVisionSession", () => {
  beforeEach(resetBudgets);
  afterEach(() => {
    vi.unstubAllEnvs();
    resetBudgets();
  });

  it("skips rungs whose API key is missing", async () => {
    vi.stubEnv("TEST_KEY_A", "");
    const session = createVisionSession({
      ...request,
      ladder: [
        tier({ id: "needs-key", requires: ["TEST_KEY_A"], call: async () => ({ text: "a", tokensUsed: 0 }) }),
        tier({ id: "no-requirements", call: async () => ({ text: "b", tokensUsed: 0 }) }),
      ],
    });

    const result = await session.next();
    expect(result?.tier).toBe("no-requirements");
    expect(session.attempts()[0]).toMatchObject({ tier: "needs-key", skipped: "no_key" });
  });

  it("skips text-only rungs when an image has to be read", async () => {
    const session = createVisionSession({
      ...request,
      hasImage: true,
      ladder: [
        tier({ id: "text-only", supportsImage: false }),
        tier({ id: "vision", call: async () => ({ text: "seen", tokensUsed: 1 }) }),
      ],
    });

    const result = await session.next();
    expect(result?.tier).toBe("vision");
    expect(session.attempts()[0]).toMatchObject({ tier: "text-only", skipped: "text_only" });
  });

  it("skips a rung whose free quota is already spent", async () => {
    claimBudget("spent", { requestsPerMinute: 1, requestsPerDay: 1 });
    claimBudget("spent", { requestsPerMinute: 1, requestsPerDay: 1 });

    const session = createVisionSession({
      ...request,
      ladder: [
        tier({ id: "spent", budgetKey: "spent", budget: { requestsPerMinute: 1, requestsPerDay: 1 } }),
        tier({ id: "fresh" }),
      ],
    });

    const result = await session.next();
    expect(result?.tier).toBe("fresh");
    expect(session.attempts()[0]).toMatchObject({ tier: "spent", skipped: "rpd" });
  });

  it("falls through to the next provider when a rung errors", async () => {
    const session = createVisionSession({
      ...request,
      ladder: [
        tier({
          id: "broken",
          call: async () => {
            throw new VisionProviderError("error", "boom", { status: 500 });
          },
        }),
        tier({ id: "backup", call: async () => ({ text: "recovers", tokensUsed: 3 }) }),
      ],
    });

    const result = await session.next();
    expect(result?.text).toBe("recovers");
    expect(result?.providerKey).toBe("gemini");
    expect(session.attempts()[0]).toMatchObject({ tier: "broken", ok: false, failure: "error", status: 500 });
  });

  it("treats a 429 as 'back off this provider', not as a fatal error", async () => {
    const secondCall = vi.fn();
    const session = createVisionSession({
      ...request,
      ladder: [
        tier({
          id: "limited",
          budgetKey: "limited",
          call: async () => {
            throw new VisionProviderError("rate_limited", "slow down", { retryAfterMs: 30_000 });
          },
        }),
        tier({
          id: "other",
          call: async () => {
            secondCall();
            return { text: "fine", tokensUsed: 0 };
          },
        }),
      ],
    });

    const result = await session.next();
    expect(result?.tier).toBe("other");
    expect(secondCall).toHaveBeenCalledTimes(1);

    // The cooled-down rung is now skipped without calling the provider again.
    const again = createVisionSession({
      ...request,
      ladder: [
        tier({
          id: "limited",
          budgetKey: "limited",
          call: async () => {
            throw new VisionProviderError("rate_limited", "slow down", { retryAfterMs: 30_000 });
          },
        }),
      ],
    });
    expect(await again.next()).toBeNull();
    expect(again.attempts()[0]).toMatchObject({ skipped: "cooldown" });
  });

  it("retries nothing and returns null when every rung is unusable", async () => {
    const session = createVisionSession({
      ...request,
      ladder: [tier({ id: "empty", call: async () => ({ text: "   ", tokensUsed: 0 }) })],
    });
    expect(await session.next()).toBeNull();
    expect(session.attempts()[0]).toMatchObject({ ok: false, failure: "error" });
  });

  it("walks the ladder one rung per next() call (first opinion → second opinion)", async () => {
    const session = createVisionSession({
      ...request,
      ladder: [
        tier({ id: "best", quality: 1, call: async () => ({ text: "first", tokensUsed: 0 }) }),
        tier({ id: "second", quality: 0.8, provider: "openrouter", call: async () => ({ text: "second", tokensUsed: 0 }) }),
      ],
    });

    expect((await session.next())?.tier).toBe("best");
    expect(session.remaining()).toEqual(["second"]);
    const second = await session.next();
    expect(second?.tier).toBe("second");
    expect(second?.attempts.map((a) => a.tier)).toEqual(["best", "second"]);
    expect(await session.next()).toBeNull();
  });
});

describe("runVisionLadder", () => {
  beforeEach(resetBudgets);

  it("returns the first configured rung's answer", async () => {
    const result = await runVisionLadder({
      ...request,
      ladder: [tier({ id: "only", label: "Only tier", call: async () => ({ text: "উত্তর", tokensUsed: 7 }) })],
    });
    expect(result).toMatchObject({ text: "উত্তর", tier: "only", provider: "Only tier", tokensUsed: 7 });
  });
});

describe("hasInlineImage", () => {
  it("detects base64 image blocks and ignores text-only turns", () => {
    expect(hasInlineImage([{ role: "user", content: "text only" }])).toBe(false);
    expect(
      hasInlineImage([
        {
          role: "user",
          content: [
            { type: "text", text: "what is this?" },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAA" } },
          ],
        },
      ])
    ).toBe(true);
  });
});

describe("buildVisionCandidates (free-only guard view)", () => {
  it("only lets free models into the ladder that gets called", () => {
    // Model IDs are read from env at module load, so the guard is exercised here
    // through the model IDs the app actually ships with.
    const candidates = buildVisionCandidates();
    const ladder = getVisionLadder();

    expect(candidates.length).toBeGreaterThanOrEqual(ladder.length);
    for (const rung of ladder) {
      expect(checkModelAllowed(rung.provider, rung.model).allowed).toBe(true);
    }
    expect(ladder.map((rung) => rung.model)).not.toContain("google/gemini-3.5-flash-preview-05-20");
  });
});
