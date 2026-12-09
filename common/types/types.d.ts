import { ImageFormat } from "@electron/types/types";

export type ImageUpscaylPayload = {
  imagePath: string;
  outputPath: string;
  scale: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  overwrite: boolean;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  processingSpeed?: "fast" | "balanced" | "safe";
  ttaMode: boolean;
  copyMetadata: boolean;
  /** Smallest allowed output width and height in px (0 = off). */
  minDimension?: number;
  /** Product fill % along its longest side on a square canvas (0 = off). */
  productFillPercent?: number;
  /** Pad non-square outputs onto a white square canvas. */
  padToSquare?: boolean;
  /** Keep within Google Merchant Center limits (64 MP, 16 MB). */
  merchantLimits?: boolean;
  /** Largest allowed width or height in px (0 = off). */
  maxLongestSide?: number;
  /** PNG data URL whose opaque pixels mark areas (logos) to remove first. */
  removeAreaMask?: string;
  /**
   * Save as "<original name>.<ext>" (as folder upscales do) instead of adding
   * an "_upscayl_<size>_<model>" suffix. Only set when the output folder is
   * not the original's folder, so originals are never overwritten.
   */
  keepFileName?: boolean;
};

export type DoubleUpscaylPayload = {
  model: string;
  /**
   * The path to the image to upscale.
   */
  imagePath: string;
  outputPath: string;
  scale: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  processingSpeed?: "fast" | "balanced" | "safe";
  ttaMode: boolean;
  copyMetadata: boolean;
  /** Smallest allowed output width and height in px (0 = off). */
  minDimension?: number;
  /** Product fill % along its longest side on a square canvas (0 = off). */
  productFillPercent?: number;
  /** Pad non-square outputs onto a white square canvas. */
  padToSquare?: boolean;
  /** Keep within Google Merchant Center limits (64 MP, 16 MB). */
  merchantLimits?: boolean;
  /** Largest allowed width or height in px (0 = off). */
  maxLongestSide?: number;
};

export type BatchUpscaylPayload = {
  batchFolderPath: string;
  outputPath: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  scale: string;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  processingSpeed?: "fast" | "balanced" | "safe";
  ttaMode: boolean;
  copyMetadata: boolean;
  /** Smallest allowed output width and height in px (0 = off). */
  minDimension?: number;
  /** Product fill % along its longest side on a square canvas (0 = off). */
  productFillPercent?: number;
  /** Pad non-square outputs onto a white square canvas. */
  padToSquare?: boolean;
  /** Keep within Google Merchant Center limits (64 MP, 16 MB). */
  merchantLimits?: boolean;
  /** Largest allowed width or height in px (0 = off). */
  maxLongestSide?: number;
};

/** Re-save one image without AI upscaling (convert / compress). */
export type ConvertImagePayload = {
  imagePath: string;
  outputPath: string;
  saveImageAs: ImageFormat;
  compression: string;
  overwrite: boolean;
  minDimension?: number;
  productFillPercent?: number;
  padToSquare?: boolean;
  merchantLimits?: boolean;
  maxLongestSide?: number;
  copyMetadata?: boolean;
  /** PNG data URL whose opaque pixels mark areas (logos) to remove first. */
  removeAreaMask?: string;
  /** Save as "<original name>.<ext>" instead of "<name>_converted.<ext>". */
  keepFileName?: boolean;
};

/** What the user dropped or picked, sorted into images and folders. */
export type ResolvedInputs = {
  images: string[];
  folders: { path: string; count: number; images: string[] }[];
};

/** Ask for details of finished outputs. */
export type GetResultsRequest =
  | { kind: "images"; pairs: { original: string; output: string }[] }
  | { kind: "folder"; inputFolder: string; outputFolder: string };

export type ResultItem = {
  name: string;
  original: string;
  output: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  originalWidth: number | null;
  originalHeight: number | null;
  originalBytes: number | null;
  status: "ok" | "warning" | "failed";
  notes: string[];
};

/** One product from an attached CSV (a product feed or download log). */
export type ProductRow = {
  sku: string;
  title: string;
  imageUrl: string;
  productUrl: string;
};

/** An attached CSV matched against the images in the job. */
export type CsvMatchResult = {
  csvName: string;
  rowCount: number;
  /** Which CSV columns were used, for display. */
  columns: { sku?: string; title?: string; imageUrl?: string; productUrl?: string };
  /** Image path -> its product row. */
  matches: Record<string, ProductRow>;
  error?: string;
};

/** A larger version of a product image found online. */
export type ImageCandidate = {
  url: string;
  width: number;
  height: number;
  /** Site the image came from. */
  host: string;
  /** Small JPEG data URL for the picker. */
  thumb: string;
  /** "lens" (reverse image search) or "title" (search by product title). */
  via: "lens" | "title";
  /** The local AI's verdict, when LM Studio is running. */
  ai?: { same: boolean; confidence: number; note: string };
};

export type FindCandidatesResult = {
  candidates: ImageCandidate[];
  original: { width: number; height: number };
  /** Whether candidates were checked by the local AI. */
  aiChecked: boolean;
  error?: string;
};
