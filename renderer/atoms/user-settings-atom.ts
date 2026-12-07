import { ImageFormat } from "@/lib/valid-formats";
import { ModelId } from "@common/models-list";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

export const customModelsPathAtom = atomWithStorage<string | null>(
  "customModelsPath",
  null,
);

export const selectedModelIdAtom = atomWithStorage<ModelId | string>(
  "selectedModelId",
  "upscayl-standard-4x",
);
export const doubleUpscaylAtom = atomWithStorage("doubleUpscayl", false);
export const gpuIdAtom = atomWithStorage("gpuId", "");
export const saveImageAsAtom = atomWithStorage<ImageFormat>(
  "saveImageAs",
  "png",
);

export const scaleAtom = atomWithStorage<string>("scale", "4");

export const batchModeAtom = atom<boolean>(false);

/**
 * The path to the last folder the user saved an image to.
 * Reset to "" if rememberOutputFolder is false.
 */
export const savedOutputPathAtom = atomWithStorage<string | null>(
  "savedOutputPath",
  null,
);

export const progressAtom = atom<string>("");

export const batchCountAtom = atom<{ done: number; total: number }>({
  done: 0,
  total: 0,
});

export const rememberOutputFolderAtom = atomWithStorage<boolean>(
  "rememberOutputFolder",
  false,
);

export const dontShowCloudModalAtom = atomWithStorage<boolean>(
  "dontShowCloudModal",
  false,
);

export const noImageProcessingAtom = atomWithStorage<boolean>(
  "noImageProcessing",
  false,
);

export const compressionAtom = atomWithStorage<number>("compression", 0);

export const overwriteAtom = atomWithStorage("overwrite", false);

export const turnOffNotificationsAtom = atomWithStorage(
  "turnOffNotifications",
  false,
);

export const ttaModeAtom = atomWithStorage("ttaMode", false);

export const viewTypeAtom = atomWithStorage<"slider" | "lens">(
  "viewType",
  "slider",
);

export const lensSizeAtom = atomWithStorage<number>("lensSize", 100);

export const customWidthAtom = atomWithStorage<number>("customWidth", 0);

export const useCustomWidthAtom = atomWithStorage<boolean>(
  "useCustomWidth",
  false,
);

export const tileSizeAtom = atomWithStorage<number | null>("tileSize", null);

/**
 * How many images/tiles upscayl-bin runs on the GPU at once.
 * "fast" = upscayl-bin default; "safe" = one at a time (slower, but avoids
 * tile corruption/artifacts on some GPUs).
 */
export const processingSpeedAtom = atomWithStorage<
  "fast" | "balanced" | "safe"
>("processingSpeed", "fast");

/** Smallest allowed output width and height in px. 0 = off. */
export const minDimensionAtom = atomWithStorage<number>("minDimension", 0);

/**
 * How much of the image the product should fill (%, along its longest side,
 * on a square canvas). 0 = off.
 */
export const productFillPercentAtom = atomWithStorage<number>(
  "productFillPercent",
  0,
);

/** Pad non-square outputs onto a white square canvas. Off by default. */
export const padToSquareAtom = atomWithStorage<boolean>("pdPadToSquare", false);

/**
 * Keep outputs within Google Merchant Center's image limits (64 megapixels,
 * 16 MB), shrinking them if needed. On by default.
 */
export const merchantLimitsAtom = atomWithStorage<boolean>(
  "merchantLimits",
  true,
);

/**
 * Run the AI upscale. Off = just convert/compress/resize (no AI), used by
 * the conversion and compression presets.
 */
export const upscaleEnabledAtom = atomWithStorage<boolean>("pdUpscale", true);

/** Largest allowed output width or height in px. 0 = off. */
export const maxLongestSideAtom = atomWithStorage<number>(
  "pdMaxLongestSide",
  0,
);

/** Light or dark mode. "system" follows the Windows/macOS setting. */
export type ThemeMode = "system" | "light" | "dark";
export const themeModeAtom = atomWithStorage<ThemeMode>(
  "pdThemeMode",
  "system",
);

// CLIENT SIDE ONLY
export const showSidebarAtom = atomWithStorage("showSidebar", true);

export const autoUpdateAtom = atomWithStorage("autoUpdate", true);

export const enableContributionAtom = atomWithStorage(
  "enableContribution",
  true,
);

export const userStatsAtom = atomWithStorage("userStats", {
  totalUpscayls: 0,
  doubleUpscayls: 0,
  batchUpscayls: 0,
  imageUpscayls: 0,
  averageUpscaylTime: 0,
  lastUpscaylDuration: 0,
  lastUsedAt: 0,
});

export const copyMetadataAtom = atomWithStorage<boolean>(
  "copyMetadata",
  false,
);
