import { describe, expect, it } from "vitest";
import { extractStructuredJson, scoreAgreement } from "./hybrid-analysis";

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
