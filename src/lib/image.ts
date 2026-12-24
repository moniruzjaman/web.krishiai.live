/**
 * image.ts — Upload limits, client-side downscaling, and server-side validation
 *
 * Why this exists: the analyser accepted photos up to 10 MB and posted them as
 * a base64 data URL, while /api/diagnose used to "compress" by truncating the
 * base64 string at 800k characters. Truncating base64 produces corrupt image
 * bytes, so every normal phone photo was sent to the vision providers as an
 * invalid image — the flagship photo-diagnosis flow silently degraded.
 *
 * Correct behaviour now:
 *   - the browser downscales/re-encodes before upload (`downscaleImageFile`),
 *   - the server validates the inline payload and rejects oversize input with a
 *     clear 413-style message instead of mutating the bytes (`parseInlineImage`).
 */

/** Hard cap on the raw file a user may pick. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/** Cap on the base64 payload actually forwarded to a provider (~600 KB image). */
export const MAX_INLINE_IMAGE_CHARS = 800_000;

/** Longest edge, in pixels, of the downscaled image we upload. */
export const MAX_IMAGE_EDGE = 1280;

/** Image types we forward to providers. */
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type InlineImageValidation =
  | { ok: true; dataUrl: string; mimeType: string; chars: number }
  | { ok: false; reason: "empty" | "not_base64_data_url" | "unsupported_type" | "too_large" };

/**
 * Validate an inline `data:` image URL that is about to be forwarded to a
 * provider. Never mutates the payload — an over-size image is rejected so the
 * caller can ask the user (or the client) to downscale.
 */
export function parseInlineImage(raw: unknown): InlineImageValidation {
  if (typeof raw !== "string" || raw.length === 0) return { ok: false, reason: "empty" };

  const match = raw.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, reason: "not_base64_data_url" };

  const mimeType = match[1].toLowerCase();
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return { ok: false, reason: "unsupported_type" };
  }
  if (raw.length > MAX_INLINE_IMAGE_CHARS) return { ok: false, reason: "too_large" };

  return { ok: true, dataUrl: raw, mimeType, chars: raw.length };
}

/** Bengali-facing message for a rejected image, so routes stay consistent. */
export type InlineImageErrorReason = "empty" | "not_base64_data_url" | "unsupported_type" | "too_large";

export function inlineImageErrorMessage(reason: InlineImageErrorReason): string {
  switch (reason) {
    case "too_large":
      return "ছবিটি অত্যন্ত বড়। অনুগ্রহ করে ছোট ছবি (সর্বোচ্চ ~৬০০ কিলোবাইট) ব্যবহার করুন।";
    case "unsupported_type":
      return "শুধুমাত্র JPEG, PNG বা WebP ছবি সমর্থিত।";
    default:
      return "ছবিটি পড়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।";
  }
}

/**
 * Browser-only: read an image File, downscale it to MAX_IMAGE_EDGE and
 * re-encode as JPEG until the data URL fits under MAX_INLINE_IMAGE_CHARS.
 * Returns a data URL ready to POST.
 */
export async function downscaleImageFile(
  file: File,
  options: { maxEdge?: number; maxChars?: number; quality?: number } = {}
): Promise<string> {
  const maxEdge = options.maxEdge ?? MAX_IMAGE_EDGE;
  const maxChars = options.maxChars ?? MAX_INLINE_IMAGE_CHARS;
  let quality = options.quality ?? 0.85;

  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0, width, height);
  if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();

  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  // Re-encode at lower quality until the payload fits, then accept.
  while (dataUrl.length > maxChars && quality > 0.35) {
    quality -= 0.15;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  return dataUrl;
}

type LoadedBitmap = ImageBitmap | HTMLImageElement;

async function loadBitmap(file: File): Promise<LoadedBitmap> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to <img> decoding (Safari/browsers without bitmap support) */
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image_decode_failed"));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
