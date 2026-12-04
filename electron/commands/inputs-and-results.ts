import fs from "fs";
import path from "path";
import sharp from "sharp";
import { dialog, shell } from "electron";
import logit from "../utils/logit";
import { getFramingNotes } from "../utils/product-framing";
import {
  GetResultsRequest,
  ResolvedInputs,
  ResultItem,
} from "../../common/types/types";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "jfif", "webp"];

const isImage = (file: string) =>
  IMAGE_EXTENSIONS.includes(path.extname(file).slice(1).toLowerCase());

const listImages = (folder: string) => {
  try {
    return fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isImage(entry.name))
      .map((entry) => path.join(folder, entry.name));
  } catch (error) {
    logit("❌ Could not read folder: ", folder, error);
    return [];
  }
};

/** Multi-select file picker for images. */
export const selectFiles = async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Choose images",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
  });
  if (canceled) return [];
  return filePaths.filter(isImage);
};

/** Sorts dropped or picked paths into image files and folders (with counts). */
export const resolveInputs = async (
  _event: unknown,
  paths: string[],
): Promise<ResolvedInputs> => {
  const images: string[] = [];
  const folders: ResolvedInputs["folders"] = [];
  for (const p of paths ?? []) {
    try {
      const stat = fs.statSync(p);
      if (stat.isDirectory()) {
        const folderImages = listImages(p);
        folders.push({
          path: p,
          count: folderImages.length,
          images: folderImages,
        });
      } else if (stat.isFile() && isImage(p)) {
        images.push(p);
      }
    } catch (error) {
      logit("❌ Could not read dropped path: ", p, error);
    }
  }
  return { images, folders };
};

const describe = async (file: string | null) => {
  if (!file || !fs.existsSync(file)) {
    return { width: null, height: null, bytes: null };
  }
  const bytes = fs.statSync(file).size;
  try {
    const meta = await sharp(file).metadata();
    return { width: meta.width ?? null, height: meta.height ?? null, bytes };
  } catch {
    return { width: null, height: null, bytes };
  }
};

const buildItem = async (
  original: string,
  output: string | null,
): Promise<ResultItem> => {
  const [orig, out] = await Promise.all([describe(original), describe(output)]);
  const exists = out.bytes !== null;
  const { warnings, info } =
    exists && output ? getFramingNotes(output) : { warnings: [], info: [] };
  // Warnings need a look; info notes (e.g. shrunk to fit Merchant Center
  // limits) are shown but leave the image marked as ready.
  const notes = [...warnings, ...info];
  return {
    name: path.basename(output && exists ? output : original),
    original,
    output: exists ? output : null,
    width: out.width,
    height: out.height,
    bytes: out.bytes,
    originalWidth: orig.width,
    originalHeight: orig.height,
    originalBytes: orig.bytes,
    status: !exists ? "failed" : warnings.length > 0 ? "warning" : "ok",
    notes: !exists
      ? ["This image wasn't upscaled. Check the logs in Settings."]
      : // Notes start with the file name; the card already shows it.
        notes.map((note) => note.replace(/^[^:]+:\s*/, "")),
  };
};

/** Sizes, file sizes and any notes for each finished image. */
export const getResults = async (
  _event: unknown,
  request: GetResultsRequest,
): Promise<ResultItem[]> => {
  if (request.kind === "images") {
    return Promise.all(
      request.pairs.map((pair) => buildItem(pair.original, pair.output)),
    );
  }
  // Folder: upscayl-bin names outputs after the input file (the extension
  // may change with the output format), so match on the name without it.
  const outputs = new Map<string, string>();
  for (const file of listImages(request.outputFolder)) {
    outputs.set(path.parse(file).name.toLowerCase(), file);
  }
  const inputs = listImages(request.inputFolder);
  return Promise.all(
    inputs.map((input) =>
      buildItem(
        input,
        outputs.get(path.parse(input).name.toLowerCase()) ?? null,
      ),
    ),
  );
};

export const showInFolder = (_event: unknown, file: string) => {
  shell.showItemInFolder(file);
};
