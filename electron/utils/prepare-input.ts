import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import logit from "./logit";

sharp.cache(false);

/** Formats upscayl-bin can read itself. */
const UPSCAYL_BIN_EXTENSIONS = ["png", "jpg", "jpeg", "jfif", "webp"];

/** Formats the app accepts. Anything not upscayl-bin's is decoded by sharp. */
export const INPUT_EXTENSIONS = [...UPSCAYL_BIN_EXTENSIONS, "avif"];

const extensionOf = (file: string) =>
  path.extname(file).slice(1).toLowerCase();

export const isInputImage = (file: string) =>
  INPUT_EXTENSIONS.includes(extensionOf(file));

const needsDecoding = (file: string) =>
  isInputImage(file) && !UPSCAYL_BIN_EXTENSIONS.includes(extensionOf(file));

const makeTempDir = () =>
  fs.mkdtempSync(path.join(os.tmpdir(), "paramount-upscaler-"));

const removeDir = (dir: string) => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (error) {
    logit("⚠️ Could not remove temp folder: ", dir, error);
  }
};

/** Lossless PNG copy of an image upscayl-bin can't read (e.g. AVIF). */
const decodeToPng = async (file: string, outFile: string) => {
  await sharp(file).rotate().png({ compressionLevel: 1 }).toFile(outFile);
};

export type PreparedImage = {
  inputDir: string;
  fileNameWithExt: string;
  cleanup: () => void;
};

/**
 * Returns a file upscayl-bin can read. Supported files are used as they are;
 * others (AVIF) are decoded to a temporary PNG with the same base name.
 */
export const prepareImage = async (
  imagePath: string,
): Promise<PreparedImage> => {
  if (!needsDecoding(imagePath)) {
    return {
      inputDir: path.dirname(imagePath),
      fileNameWithExt: path.basename(imagePath),
      cleanup: () => {},
    };
  }
  const dir = makeTempDir();
  const fileNameWithExt = `${path.parse(imagePath).name}.png`;
  logit("🔁 Decoding for upscaling: ", imagePath);
  try {
    await decodeToPng(imagePath, path.join(dir, fileNameWithExt));
  } catch (error) {
    removeDir(dir);
    throw error;
  }
  return { inputDir: dir, fileNameWithExt, cleanup: () => removeDir(dir) };
};

/**
 * Returns a folder upscayl-bin can read. If the folder holds no images that
 * need decoding it is used as it is. Otherwise a temporary folder is filled
 * with the other images (hard links, or copies across drives) and PNG
 * versions of the rest, keeping each file's base name so outputs still match
 * their originals.
 */
export const prepareFolder = async (
  folder: string,
): Promise<{ inputDir: string; cleanup: () => void }> => {
  const files = fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isInputImage(entry.name))
    .map((entry) => entry.name);
  if (!files.some(needsDecoding)) {
    return { inputDir: folder, cleanup: () => {} };
  }

  const dir = makeTempDir();
  logit("🔁 Staging folder for upscaling: ", folder, " -> ", dir);
  try {
    for (const name of files) {
      const source = path.join(folder, name);
      if (needsDecoding(name)) {
        const target = path.join(dir, `${path.parse(name).name}.png`);
        // A PNG of the same name in the folder wins; skip the decoded copy.
        if (fs.existsSync(target)) continue;
        try {
          await decodeToPng(source, target);
        } catch (error) {
          logit("❌ Could not decode: ", source, error);
        }
      } else {
        const target = path.join(dir, name);
        if (fs.existsSync(target)) fs.rmSync(target);
        try {
          fs.linkSync(source, target);
        } catch {
          fs.copyFileSync(source, target);
        }
      }
    }
  } catch (error) {
    removeDir(dir);
    throw error;
  }
  return { inputDir: dir, cleanup: () => removeDir(dir) };
};
