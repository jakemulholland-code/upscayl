import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import type * as Ort from "onnxruntime-node";
import { loadOnnx } from "./load-onnx";
import { inpaintModelPath } from "./get-resource-paths";
import logit from "./logit";

sharp.cache(false);

/** LaMa (lama_fp32.onnx) only takes 512x512 inputs. */
const MODEL_SIZE = 512;
/** Grow the painted mask by this many model pixels to catch logo edges. */
const DILATE = 4;
/** Mask alpha at or above this counts as painted. */
const THRESHOLD = 32;

let sessionPromise: Promise<Ort.InferenceSession> | null = null;

const getSession = () => {
  if (!sessionPromise) {
    logit("🧽 Loading area removal model: ", inpaintModelPath);
    sessionPromise = loadOnnx().InferenceSession.create(inpaintModelPath).catch(
      (error) => {
        sessionPromise = null;
        throw error;
      },
    );
  }
  return sessionPromise;
};

/** Separable max filter on a 0/1 mask. */
const dilate = (mask: Uint8Array, w: number, h: number, r: number) => {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dx = -r; dx <= r && !v; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w && mask[y * w + xx]) v = 1;
      }
      tmp[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dy = -r; dy <= r && !v; dy++) {
        const yy = y + dy;
        if (yy >= 0 && yy < h && tmp[yy * w + x]) v = 1;
      }
      out[y * w + x] = v;
    }
  }
  return out;
};

const dataUrlToBuffer = (dataUrl: string) =>
  Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");

/**
 * Fills the painted areas of an image (a logo, a label) with the LaMa
 * inpainting model and returns the result as a lossless PNG, or null when
 * nothing was painted. The mask is a PNG whose opaque pixels mark the area
 * to remove; it's scaled to the image if its size differs.
 *
 * LaMa works at 512x512, so only a region around the painted area is sent
 * to it (at full resolution when the area is small) and only the painted
 * pixels, slightly grown and feathered, are replaced in the original.
 */
export const removeMarkedArea = async (
  imagePath: string,
  maskDataUrl: string,
): Promise<Buffer | null> => {
  const meta = await sharp(imagePath).metadata();
  const { data: rgba, info } = await sharp(imagePath)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;

  const maskAlpha = await sharp(dataUrlToBuffer(maskDataUrl))
    .ensureAlpha()
    .resize(W, H, { fit: "fill" })
    .extractChannel(3)
    .raw()
    .toBuffer();

  // Bounding box of the painted area.
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (maskAlpha[y * W + x] >= THRESHOLD) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;

  // A region about twice the painted area, at least 512px where the image
  // allows, so the model sees enough of the surrounding surface.
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const side = Math.max(MODEL_SIZE, Math.round(Math.max(bw, bh) * 2) + 64);
  const cw = Math.min(W, side);
  const ch = Math.min(H, side);
  const cx = Math.min(Math.max(0, Math.round((x0 + x1) / 2 - cw / 2)), W - cw);
  const cy = Math.min(Math.max(0, Math.round((y0 + y1) / 2 - ch / 2)), H - ch);
  logit(
    "🧽 Removing marked area: ",
    JSON.stringify({ image: `${W}x${H}`, box: [x0, y0, bw, bh], crop: [cx, cy, cw, ch] }),
  );

  const cropRgb = Buffer.alloc(cw * ch * 3);
  const cropMask = Buffer.alloc(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const s = (cy + y) * W + (cx + x);
      const d = y * cw + x;
      cropRgb[d * 3] = rgba[s * 4];
      cropRgb[d * 3 + 1] = rgba[s * 4 + 1];
      cropRgb[d * 3 + 2] = rgba[s * 4 + 2];
      cropMask[d] = maskAlpha[s];
    }
  }

  const modelRgb = await sharp(cropRgb, { raw: { width: cw, height: ch, channels: 3 } })
    .resize(MODEL_SIZE, MODEL_SIZE, { fit: "fill" })
    .raw()
    .toBuffer();
  const modelMaskRaw = await sharp(cropMask, { raw: { width: cw, height: ch, channels: 1 } })
    .resize(MODEL_SIZE, MODEL_SIZE, { fit: "fill" })
    .extractChannel(0)
    .raw()
    .toBuffer();
  const binary = new Uint8Array(MODEL_SIZE * MODEL_SIZE);
  for (let i = 0; i < binary.length; i++) binary[i] = modelMaskRaw[i] >= THRESHOLD ? 1 : 0;
  const hole = dilate(binary, MODEL_SIZE, MODEL_SIZE, DILATE);

  const N = MODEL_SIZE * MODEL_SIZE;
  const image = new Float32Array(3 * N);
  const mask = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    image[i] = modelRgb[i * 3] / 255;
    image[N + i] = modelRgb[i * 3 + 1] / 255;
    image[2 * N + i] = modelRgb[i * 3 + 2] / 255;
    mask[i] = hole[i];
  }

  const session = await getSession();
  const ort = loadOnnx();
  const started = Date.now();
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor("float32", image, [1, 3, MODEL_SIZE, MODEL_SIZE]),
    [session.inputNames[1]]: new ort.Tensor("float32", mask, [1, 1, MODEL_SIZE, MODEL_SIZE]),
  });
  logit("🧽 Area removal model ran in ", Date.now() - started, "ms");
  const out = outputs[session.outputNames[0]].data as Float32Array;

  // The model returns 0-255 values, channels first.
  const filled = Buffer.alloc(N * 3);
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 3; c++) {
      const v = out[c * N + i];
      filled[i * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    }
  }

  const scale = cw / MODEL_SIZE;
  const filledCrop = await sharp(filled, { raw: { width: MODEL_SIZE, height: MODEL_SIZE, channels: 3 } })
    .resize(cw, ch, { fit: "fill" })
    .raw()
    .toBuffer();
  // Feathered blend weight: the grown mask, softened less than it was grown
  // so every painted pixel is fully replaced.
  const holeBytes = Buffer.from(hole.map((v) => v * 255));
  const weight = await sharp(holeBytes, { raw: { width: MODEL_SIZE, height: MODEL_SIZE, channels: 1 } })
    .resize(cw, ch, { fit: "fill" })
    .blur(Math.max(0.5, scale * 1.5))
    // Sharp hands single-channel images back as RGB after a blur.
    .extractChannel(0)
    .raw()
    .toBuffer();

  const result = Buffer.from(rgba);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const d = y * cw + x;
      const a = weight[d] / 255;
      if (a === 0) continue;
      const s = ((cy + y) * W + (cx + x)) * 4;
      for (let c = 0; c < 3; c++) {
        result[s + c] = Math.round(result[s + c] * (1 - a) + filledCrop[d * 3 + c] * a);
      }
    }
  }

  let png = sharp(result, { raw: { width: W, height: H, channels: 4 } });
  if (!meta.hasAlpha) png = png.removeAlpha();
  return png.png({ compressionLevel: 1 }).toBuffer();
};

/**
 * Removes the painted areas and saves the result as a temporary PNG with
 * the original's base name, so output file names still match it.
 */
export const prepareWithAreaRemoved = async (
  imagePath: string,
  maskDataUrl: string,
): Promise<{ inputDir: string; fileNameWithExt: string; cleanup: () => void } | null> => {
  const png = await removeMarkedArea(imagePath, maskDataUrl);
  if (!png) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paramount-upscaler-"));
  const fileNameWithExt = `${path.parse(imagePath).name}.png`;
  fs.writeFileSync(path.join(dir, fileNameWithExt), png);
  return {
    inputDir: dir,
    fileNameWithExt,
    cleanup: () => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (error) {
        logit("⚠️ Could not remove temp folder: ", dir, error);
      }
    },
  };
};
