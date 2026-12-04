import fs from "fs";
import path from "path";
import sharp from "sharp";

// Don't keep files open/cached between runs: on Windows a cached handle can
// stop us (or the user) from overwriting the output file.
sharp.cache(false);

export type ProductFramingOptions = {
  /** Smallest allowed width AND height in px. 0 or undefined = off. */
  minDimension?: number;
  /**
   * How much of the image the product should fill, in percent, measured along
   * the product's longest side on a square canvas. 0 or undefined = off.
   */
  productFillPercent?: number;
  /** Upscayl's compression setting (0 = best quality). */
  compression?: number | string;
};

export type ProductFramingResult = {
  changed: boolean;
  width: number;
  height: number;
  /** Product's longest side as a % of the canvas, when framing was applied. */
  productFill: number | null;
  warnings: string[];
};

export const FRAMING_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

/**
 * Notes from the last framing of each output file, keyed by normalised
 * path, so the results gallery can show why an image needs a look.
 */
const framingNotes = new Map<string, string[]>();
const noteKey = (file: string) => path.resolve(file).toLowerCase();
export const getFramingNotes = (file: string) =>
  framingNotes.get(noteKey(file)) ?? [];

/** How different (0-255 per channel) colours can be and still count as background. */
const BACKGROUND_THRESHOLD = 24;

export const isProductFramingEnabled = (opts: ProductFramingOptions) =>
  (opts.minDimension ?? 0) > 0 || (opts.productFillPercent ?? 0) > 0;

type RGBA = { r: number; g: number; b: number; alpha: number };

/** Reads the four corner pixels (RGBA, alpha 0-255). */
const readCorners = async (input: Buffer, width: number, height: number) => {
  const { data } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number): RGBA => {
    const i = (y * width + x) * 4;
    return { r: data[i], g: data[i + 1], b: data[i + 2], alpha: data[i + 3] };
  };
  return [px(0, 0), px(width - 1, 0), px(0, height - 1), px(width - 1, height - 1)];
};

const similar = (a: RGBA, b: RGBA) => {
  // Fully transparent pixels match whatever their RGB is.
  if (a.alpha < 16 && b.alpha < 16) return true;
  return (
    Math.abs(a.r - b.r) <= BACKGROUND_THRESHOLD &&
    Math.abs(a.g - b.g) <= BACKGROUND_THRESHOLD &&
    Math.abs(a.b - b.b) <= BACKGROUND_THRESHOLD &&
    Math.abs(a.alpha - b.alpha) <= BACKGROUND_THRESHOLD
  );
};

const encode = (img: sharp.Sharp, ext: string, compression: number) => {
  const quality = Math.min(100, Math.max(1, 100 - compression));
  switch (ext) {
    case "jpg":
    case "jpeg":
      return img.flatten({ background: "#ffffff" }).jpeg({ quality });
    case "webp":
      return img.webp({ quality });
    default:
      return img.png({
        compressionLevel: Math.min(9, Math.max(0, Math.round((compression / 100) * 9))),
      });
  }
};

/**
 * Post-processes an upscaled image in place:
 * 1. Product fill: trims the plain background around the product, then pads it
 *    back onto a square canvas (in the background colour) so the product's
 *    longest side is at least `productFillPercent`% of the canvas.
 * 2. Minimum size: if width or height is still below `minDimension`, enlarges
 *    the image (Lanczos) so both are at least that size.
 * Images whose corners aren't a plain, matching colour are not reframed (we
 * can't tell product from background), and a warning is returned instead.
 */
export const applyProductFraming = async (
  file: string,
  opts: ProductFramingOptions,
): Promise<ProductFramingResult> => {
  const minDimension = Math.max(0, Math.round(Number(opts.minDimension) || 0));
  const fill = Math.min(100, Math.max(0, Number(opts.productFillPercent) || 0));
  const compression = Number(opts.compression) || 0;
  const ext = path.extname(file).slice(1).toLowerCase();
  const warnings: string[] = [];

  const original = await fs.promises.readFile(file);
  const meta = await sharp(original).metadata();
  let width = meta.width ?? 0;
  let height = meta.height ?? 0;
  let pipeline: Buffer = original;
  let changed = false;
  let productFill: number | null = null;

  if (fill > 0 && width > 1 && height > 1) {
    const corners = await readCorners(original, width, height);
    const plain = corners.every((c) => similar(c, corners[0]));
    if (!plain) {
      warnings.push(
        `${path.basename(file)}: background isn't a plain colour, so the product fill wasn't applied.`,
      );
    } else {
      const bg = corners[0];
      const transparent = bg.alpha < 128;
      let trimmed: { data: Buffer; info: sharp.OutputInfo } | null = null;
      try {
        trimmed = await sharp(original)
          .trim({ threshold: BACKGROUND_THRESHOLD })
          .toBuffer({ resolveWithObject: true });
      } catch {
        // sharp throws when the whole image is background.
      }
      if (!trimmed || trimmed.info.width < 2 || trimmed.info.height < 2) {
        warnings.push(`${path.basename(file)}: no product found to frame.`);
      } else {
        const pw = trimmed.info.width;
        const ph = trimmed.info.height;
        const longest = Math.max(pw, ph);
        // floor() so the product never ends up below the requested fill.
        const side = Math.max(longest, Math.floor((longest * 100) / fill));
        const left = Math.floor((side - pw) / 2);
        const top = Math.floor((side - ph) / 2);
        const background =
          transparent && ext !== "jpg" && ext !== "jpeg"
            ? { r: 0, g: 0, b: 0, alpha: 0 }
            : transparent
              ? { r: 255, g: 255, b: 255, alpha: 1 }
              : { r: bg.r, g: bg.g, b: bg.b, alpha: 1 };
        pipeline = await sharp(trimmed.data)
          .extend({
            left,
            right: side - pw - left,
            top,
            bottom: side - ph - top,
            background,
          })
          .toBuffer();
        width = height = side;
        productFill = (longest / side) * 100;
        changed = true;
      }
    }
  }

  if (minDimension > 0 && (width < minDimension || height < minDimension)) {
    const factor = minDimension / Math.min(width, height);
    const newWidth = Math.max(minDimension, Math.ceil(width * factor));
    const newHeight = Math.max(minDimension, Math.ceil(height * factor));
    pipeline = await sharp(pipeline)
      .resize(newWidth, newHeight, { fit: "fill", kernel: "lanczos3" })
      .toBuffer();
    warnings.push(
      `${path.basename(file)}: was ${width}x${height} after upscaling, enlarged to ${newWidth}x${newHeight} to reach the ${minDimension}px minimum. Use a higher scale for sharper results.`,
    );
    width = newWidth;
    height = newHeight;
    changed = true;
  }

  if (changed) {
    const out = await encode(sharp(pipeline), ext, compression).toBuffer();
    await fs.promises.writeFile(file, out);
  }

  framingNotes.set(noteKey(file), warnings);
  return { changed, width, height, productFill, warnings };
};
