/**
 * /api/diagnose/feedback — Diagnosis Feedback Endpoint
 *
 * Accepts user feedback on diagnosis accuracy.
 * Saves feedback to Turso DB for model improvement and quality tracking.
 * Falls back to console logging if Turso is not configured.
 */

import { NextRequest, NextResponse } from "next/server";
import { saveDiagnosisFeedback, hasTurso } from "@/lib/turso";
import { checkRateLimit } from "@/lib/rate-limit";

// ─── Vercel Function Config ──────────────────────────────────────────────────
export const maxDuration = 10;

const MAX_COMMENT_LENGTH = 1000;
const MAX_LABEL_LENGTH = 120;

function clip(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

export async function POST(req: NextRequest) {
  try {
    // Feedback is public and writes to the database — throttle and cap it.
    const limit = await checkRateLimit(req, "diagnose_feedback", 20, 10 * 60 * 1000);
    if (!limit.ok) {
      return NextResponse.json(
        { ok: false, error: "অনুরোধের সীমা অতিক্রম করেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const sessionId = clip(body.session_id, 80);
    const crop = clip(body.crop, MAX_LABEL_LENGTH);
    const diseaseName = clip(body.disease_name, MAX_LABEL_LENGTH);
    const userComment = clip(body.user_comment, MAX_COMMENT_LENGTH);
    const correctDiagnosis = clip(body.correct_diagnosis, MAX_LABEL_LENGTH);
    const approved = body.approved === true || body.approved === "true";

    if (!sessionId) {
      return NextResponse.json(
        { ok: false, error: "session_id is required" },
        { status: 400 }
      );
    }

    // Save to Turso DB if configured
    if (hasTurso()) {
      try {
        await saveDiagnosisFeedback({
          session_id: sessionId,
          crop: crop || "unknown",
          disease_name: diseaseName,
          approved,
          user_comment: userComment,
          correct_diagnosis: correctDiagnosis,
        });
      } catch (dbErr: any) {
        console.error("Turso feedback save error:", dbErr?.message || dbErr);
        // Continue — don't fail the request if DB write fails
      }
    }

    // Structured server log without user-authored text (no PII in logs).
    console.log("[DIAGNOSIS FEEDBACK]", {
      session_id: sessionId,
      crop: crop || "unknown",
      disease_name: diseaseName || null,
      approved,
      comment_length: userComment?.length ?? 0,
      corrected: Boolean(correctDiagnosis),
      turso_saved: hasTurso(),
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      message: approved
        ? "ধন্যবাদ! আপনার মতামত গ্রহণ করা হয়েছে।"
        : "ধন্যবাদ! আপনার সংশোধন সিস্টেম উন্নত করতে সাহায্য করবে।",
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Feedback submission failed";
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500 }
    );
  }
}
