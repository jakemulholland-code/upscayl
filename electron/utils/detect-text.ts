import sharp from "sharp";
import type * as Ort from "onnxruntime-node";
import { loadOnnx } from "./load-onnx";
import { textDetectionModelPath } from "./get-resource-paths";
import logit from "./logit";

sharp.cache(false);

/** Longest side the detector sees; sizes are rounded to multiples of 32. */
const MAX_SIDE = 960;
/** Probability-map threshold for a pixel to count as text. */
const PIXEL_THRESHOLD = 0.3;
/** Mean probability a region needs to be kept. */
const BOX_THRESHOLD = 0.6;
/** DBNet shrinks text regions; grow boxes back by this ratio. */
const UNCLIP_RATIO = 1.6;

// PaddleOCR detection models expect BGR input with ImageNet normalisation.
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export type DetectedBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
};

let sessionPromise: Promise<Ort.InferenceSession> | null = null;

const getSession = () => {
  if (!sessionPromise) {
    logit("🔎 Loading text detection model: ", textDetectionModelPath);
    sessionPromise = loadOnnx().InferenceSession.create(textDetectionModelPath).catch(
      (error) => {
        sessionPromise = null;
        throw error;
      },
    );
  }
  return sessionPromise;
};

/**
 * Finds printed text (wordmarks, labels) in an image with the PaddleOCR
 * DBNet detector. Returns axis-aligned boxes in the image's own pixels,
 * after EXIF rotation, largest first.
 */
export const detectText = async (imagePath: string): Promise<DetectedBox[]> => {
  const meta = await sharp(imagePath).rotate().metadata();
  // metadata() reports pre-rotation size; swap for 90° orientations.
  const rotated = (meta.orientation ?? 1) >= 5;
  const W = (rotated ? meta.height : meta.width) ?? 0;
  const H = (rotated ? meta.width : meta.height) ?? 0;
  if (!W || !H) return [];

  const ratio = Math.min(1, MAX_SIDE / Math.max(W, H));
  const w = Math.max(32, Math.round((W * ratio) / 32) * 32);
  const h = Math.max(32, Math.round((H * ratio) / 32) * 32);

  const rgb = await sharp(imagePath)
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize(w, h, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();

  const N = w * h;
  const input = new Float32Array(3 * N);
  for (let i = 0; i < N; i++) {
    // Channel order B, G, R.
    for (let c = 0; c < 3; c++) {
      const v = rgb[i * 3 + (2 - c)] / 255;
      input[c * N + i] = (v - MEAN[c]) / STD[c];
    }
  }

  const session = await getSession();
  const ort = loadOnnx();
  const started = Date.now();
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, h, w]),
  });
  const prob = outputs[session.outputNames[0]].data as Float32Array;
  logit("🔎 Text detection ran in ", Date.now() - started, "ms");

  // Connected regions of the thresholded map (4-connected flood fill).
  const label = new Int32Array(N);
  const boxes: DetectedBox[] = [];
  const stack: number[] = [];
  let next = 0;
  for (let start = 0; start < N; start++) {
    if (label[start] || prob[start] < PIXEL_THRESHOLD) continue;
    next++;
    label[start] = next;
    stack.push(start);
    let x0 = w, y0 = h, x1 = 0, y1 = 0, sum = 0, count = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      sum += prob[i];
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const neighbours = [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ];
      for (const n of neighbours) {
        if (n >= 0 && !label[n] && prob[n] >= PIXEL_THRESHOLD) {
          label[n] = next;
          stack.push(n);
        }
      }
    }
    const score = sum / count;
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (score < BOX_THRESHOLD || Math.min(bw, bh) < 3) continue;

    // Unclip: grow by area * ratio / perimeter, as DBNet post-processing does.
    const grow = (bw * bh * UNCLIP_RATIO) / (2 * (bw + bh));
    const sx = W / w;
    const sy = H / h;
    const left = Math.max(0, (x0 - grow) * sx);
    const top = Math.max(0, (y0 - grow) * sy);
    const right = Math.min(W, (x1 + 1 + grow) * sx);
    const bottom = Math.min(H, (y1 + 1 + grow) * sy);
    boxes.push({
      x: Math.round(left),
      y: Math.round(top),
      width: Math.round(right - left),
      height: Math.round(bottom - top),
      score: Math.round(score * 100) / 100,
    });
  }

  boxes.sort((a, b) => b.width * b.height - a.width * a.height);
  logit("🔎 Found text boxes: ", boxes.length);
  return boxes;
};
