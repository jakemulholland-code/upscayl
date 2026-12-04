import getModelScale from "../../common/check-model-scale";
import { getPlatform } from "./get-device-specs";
import { ImageFormat } from "../types/types";
const slash: string = getPlatform() === "win" ? "\\" : "/";

export type ProcessingSpeed = "fast" | "balanced" | "safe";

/**
 * upscayl-bin's -j flag is load:proc:save thread counts (default 1:2:2).
 * With 2 proc threads, two images/tiles run on the GPU at once. That is
 * fastest, but on some GPUs (notably Intel Arc/integrated) it can corrupt
 * tiles and show up as artifacts. Fewer proc threads = slower but safer.
 */
const PROCESSING_SPEED_THREADS: Record<ProcessingSpeed, string | null> = {
  fast: null, // upscayl-bin default (1:2:2)
  balanced: "1:1:2",
  safe: "1:1:1",
};

/** upscayl-bin rejects tile sizes below 32 ("Invalid tile size!"). */
export const MIN_TILE_SIZE = 32;

export const getTileAndSpeedArguments = (
  tileSize: number | null | undefined,
  processingSpeed: ProcessingSpeed | undefined,
): string[] => {
  const args: string[] = [];
  if (tileSize && tileSize > 0) {
    args.push("-t", Math.max(MIN_TILE_SIZE, Math.round(tileSize)).toString());
  }
  const threads = PROCESSING_SPEED_THREADS[processingSpeed ?? "fast"];
  if (threads) args.push("-j", threads);
  return args;
};

export const getSingleImageArguments = ({
  inputDir,
  fileNameWithExt,
  outFile,
  modelsPath,
  model,
  scale,
  gpuId,
  saveImageAs,
  customWidth,
  tileSize,
  processingSpeed,
  compression,
  ttaMode,
}: {
  inputDir: string;
  fileNameWithExt: string;
  outFile: string;
  modelsPath: string;
  model: string;
  scale: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  customWidth: string;
  tileSize: number;
  processingSpeed?: ProcessingSpeed;
  compression: string;
  ttaMode: boolean;
}) => {
  const modelScale = getModelScale(model);
  let includeScale = modelScale !== scale && !customWidth;
  return [
    // INPUT IMAGE
    "-i",
    inputDir + slash + fileNameWithExt,
    // OUTPUT IMAGE
    "-o",
    outFile,
    // OUTPUT SCALE
    includeScale ? "-s" : "",
    includeScale ? scale : "",
    // MODELS PATH
    "-m",
    modelsPath,
    // MODEL NAME
    "-n",
    model,
    // GPU ID
    gpuId ? "-g" : "",
    gpuId ? gpuId : "",
    // FORMAT
    "-f",
    saveImageAs,
    // CUSTOM WIDTH
    customWidth ? `-w` : "",
    customWidth ? customWidth : "",
    // COMPRESSION
    "-c",
    compression,
    // TILE SIZE + PROCESSING SPEED
    ...getTileAndSpeedArguments(tileSize, processingSpeed),
    // TTA MODE
    ttaMode ? "-x" : "",
  ];
};

export const getDoubleUpscaleArguments = ({
  inputDir,
  fullfileName,
  outFile,
  modelsPath,
  scale,
  model,
  gpuId,
  saveImageAs,
  customWidth,
  tileSize,
  processingSpeed,
}: {
  inputDir: string;
  fullfileName: string;
  outFile: string;
  modelsPath: string;
  scale: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  customWidth: string;
  tileSize: number;
  processingSpeed?: ProcessingSpeed;
}) => {
  const modelScale = getModelScale(model);
  let includeScale = modelScale !== scale && !customWidth;
  return [
    // INPUT IMAGE
    "-i",
    inputDir + slash + fullfileName,
    // OUTPUT IMAGE
    "-o",
    outFile,
    // OUTPUT SCALE
    includeScale ? "-s" : "",
    includeScale ? scale : "",
    // MODELS PATH
    "-m",
    modelsPath,
    // MODEL NAME
    "-n",
    model,
    // GPU ID
    gpuId ? `-g` : "",
    gpuId ? gpuId : "",
    // FORMAT
    "-f",
    saveImageAs,
    // TILE SIZE + PROCESSING SPEED
    ...getTileAndSpeedArguments(tileSize, processingSpeed),
  ];
};

export const getDoubleUpscaleSecondPassArguments = ({
  outFile,
  modelsPath,
  model,
  gpuId,
  saveImageAs,
  scale,
  customWidth,
  compression,
  tileSize,
  processingSpeed,
  ttaMode,
}: {
  outFile: string;
  modelsPath: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  scale: string;
  customWidth: string;
  compression: string;
  tileSize: number;
  processingSpeed?: ProcessingSpeed;
  ttaMode: boolean;
}) => {
  const modelScale = getModelScale(model);
  let includeScale = modelScale !== scale && !customWidth;
  return [
    // INPUT IMAGE
    "-i",
    outFile,
    // OUTPUT IMAGE
    "-o",
    outFile,
    // OUTPUT SCALE
    includeScale ? "-s" : "",
    includeScale ? scale : "",
    // MODELS PATH
    "-m",
    modelsPath,
    // MODEL NAME
    "-n",
    model,
    // GPU ID
    gpuId ? `-g` : "",
    gpuId ? gpuId : "",
    // FORMAT
    "-f",
    saveImageAs,
    // CUSTOM WIDTH
    customWidth ? `-w` : "",
    customWidth ? customWidth : "",
    // COMPRESSION
    "-c",
    compression,
    // TILE SIZE + PROCESSING SPEED
    ...getTileAndSpeedArguments(tileSize, processingSpeed),
    // TTA MODE
    ttaMode ? "-x" : "",
  ];
};

export const getBatchArguments = ({
  inputDir,
  outputDir,
  modelsPath,
  model,
  gpuId,
  saveImageAs,
  scale,
  customWidth,
  compression,
  tileSize,
  processingSpeed,
  ttaMode,
}: {
  inputDir: string;
  outputDir: string;
  modelsPath: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  scale: string;
  customWidth: string;
  compression: string;
  tileSize: number;
  processingSpeed?: ProcessingSpeed;
  ttaMode: boolean;
}) => {
  const modelScale = getModelScale(model);
  let includeScale = modelScale !== scale && !customWidth;

  return [
    // INPUT IMAGE
    "-i",
    inputDir,
    // OUTPUT IMAGE
    "-o",
    outputDir,
    // OUTPUT SCALE
    includeScale ? "-s" : "",
    includeScale ? scale : "",
    // MODELS PATH
    "-m",
    modelsPath,
    // MODEL NAME
    "-n",
    model,
    // GPU ID
    gpuId ? `-g` : "",
    gpuId ? gpuId : "",
    // FORMAT
    "-f",
    saveImageAs,
    // CUSTOM WIDTH
    customWidth ? `-w` : "",
    customWidth ? customWidth : "",
    // COMPRESSION
    "-c",
    compression,
    // TILE SIZE + PROCESSING SPEED
    ...getTileAndSpeedArguments(tileSize, processingSpeed),
    // TTA MODE
    ttaMode ? "-x" : "",
  ];
};
