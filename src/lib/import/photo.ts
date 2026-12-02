/**
 * Getting a photo ready for the AI: re-encoded as a JPEG, no bigger than
 * 1600 px on its longest side, small enough to send (base64 under the
 * server's limit). Phones take 4000 px photos of several MB; the text on
 * a recipe card reads fine at this size.
 */

/** The size an image of w × h should be drawn at so neither side passes `max`. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Longest side and JPEG quality to try, in order, until the result fits. */
export const PHOTO_ATTEMPTS = [
  { max: 1600, quality: 0.82 },
  { max: 1600, quality: 0.65 },
  { max: 1200, quality: 0.6 },
  { max: 1000, quality: 0.5 },
] as const;

/** The most base64 characters the AI job accepts. */
export const MAX_PHOTO_BASE64 = 1_900_000;

export class PhotoError extends Error {}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new PhotoError("unreadable"));
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

/** A photo file → base64 of a JPEG that fits the limit; throws PhotoError if it can't. */
export async function preparePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new PhotoError("not_image");
  let bitmap: ImageBitmap;
  try {
    // imageOrientation applies the phone's rotation, so the text isn't sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError("unreadable");
  }
  try {
    for (const { max, quality } of PHOTO_ATTEMPTS) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PhotoError("unreadable");
      // JPEG has no transparency: a transparent PNG would turn black.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
      if (!blob) throw new PhotoError("unreadable");
      const base64 = await toBase64(blob);
      if (base64.length <= MAX_PHOTO_BASE64) return base64;
    }
  } finally {
    bitmap.close();
  }
  throw new PhotoError("too_large");
}
