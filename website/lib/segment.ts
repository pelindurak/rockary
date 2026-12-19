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

export type Segmenter = (image: RawImage, box: Rect) => Promise<RockMask | null>;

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

async function run(image: RawImage, box: Rect): Promise<RockMask> {
  const { ort, encoder, decoder } = await loadSessions();
  const { width: W, height: H } = image;
  const scale = MODEL_SIDE / Math.max(W, H);
  const nw = Math.round(W * scale);
  const nh = Math.round(H * scale);

  // The encoder takes the picture resized to 1024 on its longest side, as 0-255 floats, height x width x 3.
  const small = await sharp(image.data, { raw: { width: W, height: H, channels: 3 } })
    .resize(nw, nh, { fit: "fill" })
    .raw()
    .toBuffer();
  const pixels = new Float32Array(small.length);
  for (let i = 0; i < small.length; i++) pixels[i] = small[i];
  const embeddings = (await encoder.run({ input_image: new ort.Tensor("float32", pixels, [nh, nw, 3]) })).image_embeddings;

  // The box is the prompt: its top left corner (label 2) and bottom right corner (label 3), in resized pixels.
  const coords = new Float32Array([box.x * scale, box.y * scale, (box.x + box.w) * scale, (box.y + box.h) * scale]);
  const out = await decoder.run({
    image_embeddings: embeddings,
    point_coords: new ort.Tensor("float32", coords, [1, 2, 2]),
    point_labels: new ort.Tensor("float32", new Float32Array([2, 3]), [1, 2]),
    mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor("float32", new Float32Array([0]), [1]),
    orig_im_size: new ort.Tensor("float32", new Float32Array([H, W]), [2]),
  });
  const logits = out.masks.data as Float32Array;
  const data = new Uint8Array(W * H);
  for (let i = 0; i < data.length; i++) data[i] = logits[i] > 0 ? 255 : 0;
  return { width: W, height: H, data };
}

/** The rock's outline, or null if the model is missing, fails or takes too long. */
export const segmentRock: Segmenter = async (image, box) => {
  if (!segmentationAvailable()) return null;
  const limit = Number(process.env.SEGMENT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(image, box),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), limit);
      }),
    ]);
  } catch (err) {
    console.log("segment failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
};
