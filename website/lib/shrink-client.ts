// Browser-side photo shrinking. Mirrors shrinkPhoto() in rate.ts so the upload stays well under
// Vercel's ~4.5 MB request limit (base64 adds a third). The server still shrinks again.
export const CLIENT_PHOTO_MAX_BYTES = 800 * 1024;
export const CLIENT_LONGEST_SIDE = 1600;
const QUALITIES = [0.85, 0.75, 0.65, 0.55];
const MIN_SIDE = 200;

/** Encodes the photo at a longest-side and quality, or returns null if it can't. */
export type Encode = (longestSide: number, quality: number) => Promise<Blob | null>;

/** Lower quality first, then smaller dimensions, until the JPEG is at most `maxBytes`. */
export async function shrinkWith(
  encode: Encode,
  maxBytes = CLIENT_PHOTO_MAX_BYTES,
  startSide = CLIENT_LONGEST_SIDE,
): Promise<Blob> {
  let side = startSide;
  let last: Blob | null = null;
  while (side >= MIN_SIDE) {
    for (const quality of QUALITIES) {
      const blob = await encode(side, quality);
      if (!blob) throw new Error("Could not encode the photo");
      if (blob.size <= maxBytes) return blob;
      last = blob;
    }
    side = Math.round(side * 0.8);
  }
  if (!last) throw new Error("Could not encode the photo");
  return last;
}

/** Shrinks a photo picked in the browser to an upright JPEG of about 800 KB. */
export async function shrinkPhotoInBrowser(file: File, maxBytes = CLIENT_PHOTO_MAX_BYTES): Promise<Blob> {
  // "from-image" applies the phone's EXIF rotation so the rock stays upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const encode: Encode = (longestSide, quality) => {
      const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return Promise.resolve(null);
      // JPEG has no transparency, so paint white first (PNG and WebP photos).
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    };
    return await shrinkWith(encode, maxBytes);
  } finally {
    bitmap.close();
  }
}

/** Raw base64 (no data: prefix), the shape POST /api/rate expects in image_base64. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
