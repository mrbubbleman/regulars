// Makes a photo small enough to store, on the device. Drawing it onto a canvas and encoding it again is also what
// removes the EXIF block, which on a phone usually holds the exact place it was taken.
import { RepoError } from "./errors";

/** About 200 KB. Demo mode keeps photos in localStorage, which holds roughly 5 million characters. */
export const MAX_PHOTO_BYTES = 200_000;
const LONGEST_EDGE = 1280;

export interface Attempt {
  width: number;
  height: number;
  quality: number;
}

export function fitWithin(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Quality goes first, because artefacts are harder to see on a phone than missing detail. Then the size drops. */
export function attempts(width: number, height: number): Attempt[] {
  return [1, 0.75, 0.5, 0.35].flatMap((scale) => {
    const size = fitWithin(width, height, LONGEST_EDGE * scale);
    return [0.82, 0.7, 0.58].map((quality) => ({ ...size, quality }));
  });
}

/** The first result that fits, or null when none does. */
export async function firstWithin(
  plan: readonly Attempt[],
  limit: number,
  encode: (attempt: Attempt) => Promise<Blob>,
): Promise<Blob | null> {
  for (const attempt of plan) {
    const blob = await encode(attempt);
    if (blob.size <= limit) return blob;
  }
  return null;
}

function encodeJpeg(source: ImageBitmap, { width, height, quality }: Attempt): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("This browser cannot draw the photo."));
  // JPEG has no transparency. Without this a cut-out PNG gets a black background.
  context.fillStyle = "white";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      // A browser that cannot write JPEG hands back a PNG instead of failing.
      (blob) => (blob?.type === "image/jpeg" ? resolve(blob) : reject(new Error("This browser cannot write a JPEG."))),
      "image/jpeg",
      quality,
    );
  });
}

/** Rejects with a RepoError whose message can be shown as it is. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  let source: ImageBitmap;
  try {
    // Turns the picture the way up it was taken. The new file has no orientation tag to do that later.
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (cause) {
    throw new RepoError("invalid", "That file could not be opened as a photo. Choose a JPEG or PNG instead.", {
      cause,
    });
  }
  try {
    const photo = await firstWithin(attempts(source.width, source.height), MAX_PHOTO_BYTES, (attempt) =>
      encodeJpeg(source, attempt),
    );
    if (photo) return photo;
  } catch (cause) {
    throw new RepoError("invalid", "This browser could not prepare that photo. Try another, or save without one.", {
      cause,
    });
  } finally {
    source.close();
  }
  throw new RepoError("invalid", "That photo is too detailed to shrink. Choose another one, or save without it.");
}
