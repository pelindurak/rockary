// Cuts the rock out of the card photo with MobileSAM (a small segmentation model, run with ONNX Runtime).
// It is given the rock's box from the AI judge and returns the rock's real outline as a mask.
// Anything that goes wrong returns null, and the card falls back to an ellipse around the box.
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

export interface RockMask {
  width: number;
  height: number;
  /** One byte per pixel: 255 on the rock, 0 elsewhere. */
  data: Uint8Array;
}

/** A pixel rectangle on the image: x, y is the top left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An RGB picture, 3 bytes per pixel. */
export interface RawImage {
  data: Buffer;
  width: number;
  height: number;
}

/** The square part of the photo that is on the card, in photo pixels. */
export interface Crop {
  left: number;
  top: number;
  side: number;
}

/** Finds the rock's outline on the card. `image` is the card picture, `box` the rock on it, `crop` where it came from. */
export type Segmenter = (image: RawImage, box: Rect, crop: Crop) => Promise<RockMask | null>;

/** The model sees the picture with its longest side at this size. */
const MODEL_SIDE = 1024;
/** Give up on the model after this long, so the card is never late. Override with SEGMENT_TIMEOUT_MS. */
const DEFAULT_TIMEOUT_MS = 4000;

type Ort = typeof import("onnxruntime-node");
interface Sessions {
  ort: Ort;
  encoder: import("onnxruntime-node").InferenceSession;
  decoder: import("onnxruntime-node").InferenceSession;
}

let sessions: Promise<Sessions> | null = null;

function modelDir(): string {
  return join(process.cwd(), "assets", "models");
}

/** Whether the model files are on disk (they are copied from shared/models at build time). */
export function segmentationAvailable(): boolean {
  return existsSync(join(modelDir(), "mobile_sam_image_encoder.onnx")) && existsSync(join(modelDir(), "sam_mask_decoder_single.onnx"));
}

/** Loads the two models once per server instance (the first card pays about a second). */
function loadSessions(): Promise<Sessions> {
  if (!sessions) {
    sessions = (async () => {
      const ort = await import("onnxruntime-node");
      const opts = { executionProviders: ["cpu"], intraOpNumThreads: 2 };
      const [encoder, decoder] = await Promise.all([
        ort.InferenceSession.create(join(modelDir(), "mobile_sam_image_encoder.onnx"), opts),
        ort.InferenceSession.create(join(modelDir(), "sam_mask_decoder_single.onnx"), opts),
      ]);
      return { ort, encoder, decoder };
    })();
    sessions.catch(() => {
      sessions = null; // try again on the next card
    });
  }
  return sessions;
}

/**
 * The slow half of the model: it reads the whole photo and needs no box, so it can run while the AI judges.
 */
async function encode(photo: Buffer) {
  const { ort, encoder, decoder } = await loadSessions();
  const meta = await sharp(photo).metadata();
  const W = meta.width!;
  const H = meta.height!;
  const scale = MODEL_SIDE / Math.max(W, H);
  const nw = Math.round(W * scale);
  const nh = Math.round(H * scale);

  // The encoder takes the picture resized to 1024 on its longest side, as 0-255 floats, height x width x 3.
  const small = await sharp(photo).removeAlpha().toColourspace("srgb").resize(nw, nh, { fit: "fill" }).raw().toBuffer();
  const pixels = new Float32Array(small.length);
  for (let i = 0; i < small.length; i++) pixels[i] = small[i];
  const embeddings = (await encoder.run({ input_image: new ort.Tensor("float32", pixels, [nh, nw, 3]) })).image_embeddings;
  return { ort, decoder, embeddings, W, H, scale };
}

/** The quick half: the rock's outline for one box, as a mask the size of the card picture. */
async function decode(encoded: Awaited<ReturnType<typeof encode>>, card: RawImage, box: Rect, crop: Crop): Promise<RockMask> {
  const { ort, decoder, embeddings, W, H, scale } = encoded;
  /** Photo pixels to card pixels. */
  const zoom = card.width / crop.side;

  // The box is the prompt: its top left corner (label 2) and bottom right corner (label 3), in resized pixels.
  const x = crop.left + box.x / zoom;
  const y = crop.top + box.y / zoom;
  const coords = new Float32Array([x * scale, y * scale, (x + box.w / zoom) * scale, (y + box.h / zoom) * scale]);
  // Ask for the mask of the whole photo at the card's scale, then cut the card's square out of it.
  const size = [Math.max(card.height, Math.round(H * zoom)), Math.max(card.width, Math.round(W * zoom))];
  const out = await decoder.run({
    image_embeddings: embeddings,
    point_coords: new ort.Tensor("float32", coords, [1, 2, 2]),
    point_labels: new ort.Tensor("float32", new Float32Array([2, 3]), [1, 2]),
    mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor("float32", new Float32Array([0]), [1]),
    orig_im_size: new ort.Tensor("float32", new Float32Array(size), [2]),
  });
  const logits = out.masks.data as Float32Array;
  const [maskH, maskW] = out.masks.dims.slice(-2);
  const left = Math.max(0, Math.min(Math.round(crop.left * zoom), maskW - card.width));
  const top = Math.max(0, Math.min(Math.round(crop.top * zoom), maskH - card.height));
  const data = new Uint8Array(card.width * card.height);
  for (let row = 0; row < card.height; row++) {
    for (let col = 0; col < card.width; col++) {
      data[row * card.width + col] = logits[(top + row) * maskW + left + col] > 0 ? 255 : 0;
    }
  }
  return { width: card.width, height: card.height, data };
}

/**
 * Starts reading the photo right away and returns the function that finds the outline once the box is known.
 * That function returns null if the model is missing, fails or keeps the card waiting too long.
 */
export function prepareSegmenter(photo: Buffer): Segmenter {
  if (!segmentationAvailable()) return () => Promise.resolve(null);
  const failed = (err: unknown): null => {
    console.log("segment failed:", err instanceof Error ? err.message : err);
    return null;
  };
  // Caught here, because nobody asks for the outline of a photo the AI rejects.
  const encoded = encode(photo).catch(failed);

  return async (card, box, crop) => {
    const limit = Number(process.env.SEGMENT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        encoded.then((e) => (e ? decode(e, card, box, crop) : null)),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), limit);
        }),
      ]);
    } catch (err) {
      return failed(err);
    } finally {
      clearTimeout(timer);
    }
  };
}
