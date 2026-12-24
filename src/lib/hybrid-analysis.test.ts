import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetBudgets } from "./ai/provider-budget";
import { extractStructuredJson, runHybridAnalysis, scoreAgreement } from "./hybrid-analysis";

const A = {
  disease_name: "Rice Leaf Blast",
  disease_name_bn: "ধানের পাতা ব্লাস্ট",
  cause_type: "fungal",
  biotic_abiotic: "biotic",
  confidence_pct: 80,
  key_recommendations: ["a", "b"],
  chemical_options: [{ name_bn: "ট্রাইসাইক্লাজোল", trade_name: "ব্রিকোল" }],
};

describe("extractStructuredJson", () => {
  it("parses the marker-delimited summary", () => {
    const text = 'intro\n---JSON_SUMMARY---\n{"disease_name":"Blast"}\n---END_JSON---\noutro';
    expect(extractStructuredJson(text)).toEqual({ disease_name: "Blast" });
  });

  it("falls back to a fenced json block", () => {
    expect(extractStructuredJson('ok\n```json\n{"confidence_pct": 70}\n```')).toEqual({ confidence_pct: 70 });
  });

  it("returns null for prose or broken json", () => {
    expect(extractStructuredJson("no json here")).toBeNull();
    expect(extractStructuredJson("---JSON_SUMMARY---\n{broken\n---END_JSON---")).toBeNull();
  });
});

describe("scoreAgreement", () => {
  it("scores identical diagnoses as full agreement", () => {
    expect(scoreAgreement(A, A)).toBe(1);
  });

  it("scores contradictory diagnoses low", () => {
    const other = {
      disease_name: "Bacterial Leaf Blight",
      disease_name_bn: "ব্যাকটেরিয়াল পাতা পোড়া",
      cause_type: "bacterial",
      biotic_abiotic: "abiotic",
      chemical_options: [{ name_bn: "কপার অক্সিক্লোরাইড" }],
    };
    expect(scoreAgreement(A, other)).toBeLessThan(0.5);
  });

  it("returns a neutral score when only one side produced structured output", () => {
    expect(scoreAgreement(A, null)).toBe(0.55);
    expect(scoreAgreement(null, A)).toBe(0.55);
    expect(scoreAgreement(null, null)).toBe(0);
  });

  it("never exceeds 1", () => {
    expect(scoreAgreement(A, { ...A, confidence_pct: 99 })).toBeLessThanOrEqual(1);
  });
});

// ── Ladder orchestration (vision is mocked: no network in tests) ─────────────
const visionMocks = vi.hoisted(() => ({ next: vi.fn(), sessions: 0 }));

vi.mock("./ai/vision", () => ({
  createVisionSession: () => {
    visionMocks.sessions += 1;
    return { next: visionMocks.next, attempts: () => [], remaining: () => [] };
  },
  getVisionLadder: () => [],
  hasInlineImage: () => false,
  // Fire-and-forget catalog refresh: must never block or throw into a diagnosis.
  ensureVisionLadderFresh: () => Promise.resolve(),
}));

function answer(tier: string, providerKey: "gemini" | "openrouter", confidence: number, name: string) {
  const structured = {
    disease_name: name,
    disease_name_bn: name,
    cause_type: "fungal",
    biotic_abiotic: "biotic",
    confidence_pct: confidence,
    key_recommendations: ["a"],
  };
  return {
    text: `---JSON_SUMMARY---${JSON.stringify(structured)}---END_JSON---`,
    provider: `${tier} label`,
    providerKey,
    model: "test-model",
    tier,
    quality: 1,
    tokensUsed: 10,
    latencyMs: 5,
    attempts: [],
  };
}

describe("runHybridAnalysis on the free vision ladder", () => {
  beforeEach(() => {
    resetBudgets();
    visionMocks.next.mockReset();
    visionMocks.sessions = 0;
  });

  it("spends exactly one provider call when the first answer is confident", async () => {
    visionMocks.next.mockResolvedValueOnce(answer("gemini-flash", "gemini", 88, "Rice Blast"));

    const result = await runHybridAnalysis({
      messages: [{ role: "user", content: "ধানের পাতায় দাগ" }],
      imageAttached: true,
      systemPrompt: "diagnose",
    });

    expect(visionMocks.next).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ consensus: false, tiers: ["gemini-flash"], agreement: 1 });
    expect(result?.structured).toMatchObject({ disease_name: "Rice Blast" });
  });

  it("asks a second, independent provider when the first answer is not confident", async () => {
    visionMocks.next
      .mockResolvedValueOnce(answer("gemini-flash", "gemini", 45, "Rice Blast"))
      .mockResolvedValueOnce(answer("openrouter-nemotron-vl", "openrouter", 80, "Rice Blast"));

    const result = await runHybridAnalysis({
      messages: [{ role: "user", content: "ধানের পাতায় দাগ" }],
      imageAttached: true,
      systemPrompt: "diagnose",
    });

    expect(visionMocks.next).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      consensus: true,
      independent: true,
      tiers: ["gemini-flash", "openrouter-nemotron-vl"],
    });
    expect(result?.provider).toContain("Vision consensus");
  });

  it("returns null when no rung could answer", async () => {
    visionMocks.next.mockResolvedValue(null);
    const result = await runHybridAnalysis({
      messages: [{ role: "user", content: "text" }],
      imageAttached: false,
      systemPrompt: "diagnose",
    });
    expect(result).toBeNull();
  });
});
