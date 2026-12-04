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
};
