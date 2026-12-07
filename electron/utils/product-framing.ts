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
  /**
   * Pad non-square images with white (centred) so width = height. Runs after
   * the product fill, so it catches images that step couldn't frame.
   */
  padToSquare?: boolean;
  /** Upscayl's compression setting (0 = best quality). */
  compression?: number | string;
  /**
   * Keep outputs within Google Merchant Center's image limits
   * (64 megapixels and 16 MB), shrinking them if needed.
   */
  merchantLimits?: boolean;
  /** Largest allowed width or height in px (0 or undefined = off). */
  maxLongestSide?: number;
};

/** Google Merchant Center: images can be at most 64 MP and 16 MB. */
export const MERCHANT_MAX_PIXELS = 64_000_000;
export const MERCHANT_MAX_BYTES = 16_000_000;

export type ProductFramingResult = {
  changed: boolean;
  width: number;
  height: number;
  /** Product's longest side as a % of the canvas, when framing was applied. */
  productFill: number | null;
  warnings: string[];
  /** Expected changes, such as shrinking to fit Merchant Center limits. */
  info: string[];
};

export const FRAMING_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

/**
 * Notes from the last framing of each output file, keyed by normalised
 * path, so the results gallery can show why an image needs a look.
 */
type FramingNotes = {
  /** Problems the user should look at. */
  warnings: string[];
  /** Things we changed that are expected and fine (e.g. shrunk to fit limits). */
  info: string[];
};
const framingNotes = new Map<string, FramingNotes>();
const noteKey = (file: string) => path.resolve(file).toLowerCase();
export const getFramingNotes = (file: string): FramingNotes =>
  framingNotes.get(noteKey(file)) ?? { warnings: [], info: [] };

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** How different (0-255 per channel) colours can be and still count as background. */
const BACKGROUND_THRESHOLD = 24;

export const isProductFramingEnabled = (opts: ProductFramingOptions) =>
  (opts.minDimension ?? 0) > 0 ||
  (opts.productFillPercent ?? 0) > 0 ||
  opts.padToSquare === true ||
  opts.merchantLimits === true ||
  (opts.maxLongestSide ?? 0) > 0;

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
      // PNG compression is lossless, so never write uncompressed files
      // (level 0 makes an 8000px image ~250 MB for no quality gain).
      return img.png({
        compressionLevel: Math.min(9, Math.max(6, Math.round((compression / 100) * 9))),
      });
  }
};

const isLossy = (ext: string) => ext === "jpg" || ext === "jpeg" || ext === "webp";

/**
 * Re-encodes an image until it's under `maxBytes`: first with stronger
 * compression (PNG level 9, or JPG/WebP quality stepping down to 80), then by
 * shrinking it, never below `minSide` on its shorter side.
 */
const fitFileSize = async (
  source: Buffer,
  ext: string,
  compression: number,
  width: number,
  height: number,
  maxBytes: number,
  minSide: number,
) => {
  const startQuality = Math.min(100, Math.max(1, 100 - compression));
  // Compression settings to try, gentlest first. Expressed as Upscayl
  // "compression" values so encode() can be reused.
  const steps = isLossy(ext)
    ? [92, 88, 84, 80]
        .filter((q) => q < startQuality)
        .map((q) => 100 - q)
    : [100]; // PNG: maximum (lossless) compression.
  let best = compression;
  let out: Buffer | null = null;
  for (const step of steps) {
    best = step;
    out = await encode(sharp(source), ext, step).toBuffer();
    if (out.length <= maxBytes) return { out, width, height, resized: false };
  }
  if (!out) out = await encode(sharp(source), ext, best).toBuffer();

  // Still too big: shrink, guessing the scale from how far over we are.
  let w = width;
  let h = height;
  let resized = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const factor = Math.min(0.95, Math.sqrt(maxBytes / out.length) * 0.97);
    let nw = Math.floor(w * factor);
    let nh = Math.floor(h * factor);
    const shortSide = Math.min(nw, nh);
    if (minSide > 0 && shortSide < minSide) {
      const lift = minSide / shortSide;
      nw = Math.ceil(nw * lift);
      nh = Math.ceil(nh * lift);
    }
    if (nw >= w && nh >= h) break; // Can't go smaller without breaking the minimum.
    w = nw;
    h = nh;
    out = await encode(
      sharp(source).resize(w, h, { fit: "fill", kernel: "lanczos3" }),
      ext,
      best,
    ).toBuffer();
    resized = true;
    if (out.length <= maxBytes) break;
  }
  return { out, width: w, height: h, resized };
};

/**
 * Post-processes an upscaled image in place:
 * 1. Product fill: trims the plain background around the product, then pads it
 *    back onto a square canvas (in the background colour) so the product's
 *    longest side is at least `productFillPercent`% of the canvas.
 * 2. Pad to square: centres a non-square image on a white square canvas.
 * 3. Minimum size: if width or height is still below `minDimension`, enlarges
 *    the image (Lanczos) so both are at least that size.
 * Images whose corners aren't a plain, matching colour are not reframed (we
 * can't tell product from background), and a warning is returned instead.
 */
export const applyProductFraming = async (
  file: string,
  opts: ProductFramingOptions,
  /**
   * Image data to process instead of reading `file`; the result is always
   * written to `file` (used when converting without upscaling).
   */
  source?: Buffer,
): Promise<ProductFramingResult> => {
  const minDimension = Math.max(0, Math.round(Number(opts.minDimension) || 0));
  const fill = Math.min(100, Math.max(0, Number(opts.productFillPercent) || 0));
  const compression = Number(opts.compression) || 0;
  const ext = path.extname(file).slice(1).toLowerCase();
  const warnings: string[] = [];
  const info: string[] = [];

  const original = source ?? (await fs.promises.readFile(file));
  const meta = await sharp(original).metadata();
  let width = meta.width ?? 0;
  let height = meta.height ?? 0;
  let pipeline: Buffer = original;
  let changed = source !== undefined;
  let productFill: number | null = null;

  if (fill > 0 && width > 1 && height > 1) {
    const corners = await readCorners(original, width, height);
    const plain = corners.every((c) => similar(c, corners[0]));
    if (!plain) {
      // With pad-to-square on the image still ends up square, so this is
      // expected rather than something to check.
      (opts.padToSquare === true ? info : warnings).push(
        `${path.basename(file)}: background isn't a plain colour, so the product fill wasn't applied${opts.padToSquare === true ? " (padded to square instead)" : ""}.`,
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

  // Pad to square: centre the image on a white canvas the size of its
  // longest side. Done before the minimum size so a square output reaches
  // the minimum on both sides.
  if (opts.padToSquare === true && width > 0 && height > 0 && width !== height) {
    const side = Math.max(width, height);
    const left = Math.floor((side - width) / 2);
    const top = Math.floor((side - height) / 2);
    pipeline = await sharp(pipeline)
      .extend({
        left,
        right: side - width - left,
        top,
        bottom: side - height - top,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .toBuffer();
    info.push(
      `${path.basename(file)}: padded from ${width}x${height} to ${side}x${side} with a white background.`,
    );
    width = height = side;
    changed = true;
  }

  if (minDimension > 0 && (width < minDimension || height < minDimension)) {
    const factor = minDimension / Math.min(width, height);
    const newWidth = Math.max(minDimension, Math.ceil(width * factor));
    const newHeight = Math.max(minDimension, Math.ceil(height * factor));
    pipeline = await sharp(pipeline)
      .resize(newWidth, newHeight, { fit: "fill", kernel: "lanczos3" })
      .toBuffer();
    warnings.push(
      `${path.basename(file)}: was ${width}x${height}, enlarged to ${newWidth}x${newHeight} to reach the ${minDimension}px minimum. Upscaling (or a higher scale) gives sharper results.`,
    );
    width = newWidth;
    height = newHeight;
    changed = true;
  }

  const limits = opts.merchantLimits === true;

  // Maximum size: shrink so the longest side fits, but never below the
  // minimum size on the shorter side.
  const maxSide = Math.max(0, Math.round(Number(opts.maxLongestSide) || 0));
  if (maxSide > 0 && Math.max(width, height) > maxSide) {
    let factor = maxSide / Math.max(width, height);
    if (minDimension > 0) {
      factor = Math.max(factor, minDimension / Math.min(width, height));
    }
    if (factor < 1) {
      const newWidth = Math.max(1, Math.round(width * factor));
      const newHeight = Math.max(1, Math.round(height * factor));
      pipeline = await sharp(pipeline)
        .resize(newWidth, newHeight, { fit: "fill", kernel: "lanczos3" })
        .toBuffer();
      info.push(
        `${path.basename(file)}: reduced from ${width}x${height} to ${newWidth}x${newHeight} to fit the ${maxSide}px maximum${Math.max(newWidth, newHeight) > maxSide ? ` as far as the ${minDimension}px minimum allows` : ""}.`,
      );
      width = newWidth;
      height = newHeight;
      changed = true;
    }
  }

  // Merchant Center: at most 64 megapixels.
  if (limits && width * height > MERCHANT_MAX_PIXELS) {
    const factor = Math.sqrt(MERCHANT_MAX_PIXELS / (width * height));
    const newWidth = Math.floor(width * factor);
    const newHeight = Math.floor(height * factor);
    pipeline = await sharp(pipeline)
      .resize(newWidth, newHeight, { fit: "fill", kernel: "lanczos3" })
      .toBuffer();
    info.push(
      `${path.basename(file)}: reduced from ${width}x${height} to ${newWidth}x${newHeight} to stay within Google Merchant Center's 64 megapixel limit.`,
    );
    width = newWidth;
    height = newHeight;
    changed = true;
  }

  let out: Buffer = changed
    ? await encode(sharp(pipeline), ext, compression).toBuffer()
    : original;

  // Merchant Center: at most 16 MB.
  if (limits && out.length > MERCHANT_MAX_BYTES) {
    const before = out.length;
    const fitted = await fitFileSize(
      pipeline,
      ext,
      compression,
      width,
      height,
      MERCHANT_MAX_BYTES,
      minDimension,
    );
    out = fitted.out;
    changed = true;
    if (out.length > MERCHANT_MAX_BYTES) {
      warnings.push(
        `${path.basename(file)}: is ${megabytes(out.length)}, over Google Merchant Center's 16 MB limit, and couldn't be made smaller without going below the minimum size. Try saving as JPG.`,
      );
    } else if (fitted.resized) {
      info.push(
        `${path.basename(file)}: reduced from ${width}x${height} (${megabytes(before)}) to ${fitted.width}x${fitted.height} (${megabytes(out.length)}) to stay within Google Merchant Center's 16 MB limit.`,
      );
    } else {
      info.push(
        `${path.basename(file)}: compressed from ${megabytes(before)} to ${megabytes(out.length)} to stay within Google Merchant Center's 16 MB limit.`,
      );
    }
    width = fitted.width;
    height = fitted.height;
  }

  if (changed) {
    await fs.promises.writeFile(file, out);
  }

  framingNotes.set(noteKey(file), { warnings, info });
  return { changed, width, height, productFill, warnings, info };
};
