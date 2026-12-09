"use client";
import { useEffect, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  BatchUpscaylPayload,
  ConvertImagePayload,
  ImageUpscaylPayload,
  ResolvedInputs,
  ResultItem,
} from "@common/types/types";
import {
  compressionAtom,
  copyMetadataAtom,
  customWidthAtom,
  gpuIdAtom,
  maxLongestSideAtom,
  merchantLimitsAtom,
  padToSquareAtom,
  minDimensionAtom,
  noImageProcessingAtom,
  overwriteAtom,
  processingSpeedAtom,
  productFillPercentAtom,
  rememberOutputFolderAtom,
  saveImageAsAtom,
  savedOutputPathAtom,
  scaleAtom,
  selectedModelIdAtom,
  tileSizeAtom,
  ttaModeAtom,
  turnOffNotificationsAtom,
  upscaleEnabledAtom,
  useCustomWidthAtom,
} from "@/atoms/user-settings-atom";
import { customModelIdsAtom } from "@/atoms/models-list-atom";
import useLogger from "../hooks/use-logger";
import getDirectoryFromPath from "@common/get-directory-from-path";

export type JobProgress = {
  done: number;
  total: number;
  /** Percent of the current image, as upscayl-bin reports it ("42.10%"). */
  percent: string;
  current: string;
};

export type JobOutcome = {
  items: ResultItem[];
  /** Folders the outputs went to, for "Open folder". */
  outputFolders: string[];
  /** Messages that aren't tied to one image (errors, general warnings). */
  messages: string[];
  stopped: boolean;
  /** "convert" when upscaling was off (convert / compress only). */
  kind: "upscale" | "convert";
};

type Pending = (result: { output: string | null; error?: string }) => void;

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const slash = (p: string) => (p.includes("\\") ? "\\" : "/");

/**
 * Runs an upscale job and reports progress. A single folder uses the batch
 * upscaler (one process, fastest); one or more images, or several folders,
 * run image by image.
 */
export function useUpscaleJob() {
  const logit = useLogger();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<JobProgress>({
    done: 0,
    total: 0,
    percent: "",
    current: "",
  });

  const pendingRef = useRef<Pending | null>(null);
  const stopRef = useRef(false);
  const messagesRef = useRef<string[]>([]);
  const modeRef = useRef<"images" | "folder" | null>(null);
  const masksRef = useRef<Record<string, string>>({});
  /** Original image path -> higher-res image to process instead. */
  const replacementsRef = useRef<Record<string, string>>({});

  const setModelIds = useSetAtom(customModelIdsAtom);

  const settings = {
    model: useAtomValue(selectedModelIdAtom),
    gpuId: useAtomValue(gpuIdAtom),
    saveImageAs: useAtomValue(saveImageAsAtom),
    scale: useAtomValue(scaleAtom),
    overwrite: useAtomValue(overwriteAtom),
    noImageProcessing: useAtomValue(noImageProcessingAtom),
    compression: useAtomValue(compressionAtom),
    customWidth: useAtomValue(customWidthAtom),
    useCustomWidth: useAtomValue(useCustomWidthAtom),
    tileSize: useAtomValue(tileSizeAtom),
    processingSpeed: useAtomValue(processingSpeedAtom),
    ttaMode: useAtomValue(ttaModeAtom),
    copyMetadata: useAtomValue(copyMetadataAtom),
    minDimension: useAtomValue(minDimensionAtom),
    productFillPercent: useAtomValue(productFillPercentAtom),
    merchantLimits: useAtomValue(merchantLimitsAtom),
    padToSquare: useAtomValue(padToSquareAtom),
    maxLongestSide: useAtomValue(maxLongestSideAtom),
    upscale: useAtomValue(upscaleEnabledAtom),
    rememberOutputFolder: useAtomValue(rememberOutputFolderAtom),
    savedOutputPath: useAtomValue(savedOutputPathAtom),
    turnOffNotifications: useAtomValue(turnOffNotificationsAtom),
  };

  // Listeners are registered once for the life of the window (the preload
  // bridge has no way to remove them), and talk to the job through refs.
  useEffect(() => {
    const w = window as any;
    if (w.__pdJobListeners) return;
    w.__pdJobListeners = true;

    const finish = (output: string | null, error?: string) => {
      const pending = pendingRef.current;
      pendingRef.current = null;
      pending?.({ output, error });
    };

    window.electron.on(ELECTRON_COMMANDS.LOG, (_: unknown, data: string) =>
      logit("🎒 BACKEND REPORTED: ", data),
    );
    window.electron.on(
      ELECTRON_COMMANDS.UPSCAYL_PROGRESS,
      (_: unknown, data: string) => {
        if (data.length > 0 && data.length < 10) {
          setProgress((p) => ({ ...p, percent: data }));
        } else {
          logit("🚧 UPSCAYL_PROGRESS: ", data);
        }
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.FOLDER_UPSCAYL_PROGRESS,
      (_: unknown, data: string) => {
        if (data.length > 0 && data.length < 10) {
          setProgress((p) => ({ ...p, percent: data }));
        } else {
          logit("🚧 FOLDER_UPSCAYL_PROGRESS: ", data);
          if (data.startsWith("Framing images")) {
            setProgress((p) => ({ ...p, current: data }));
          }
        }
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.FOLDER_UPSCAYL_COUNT,
      (_: unknown, data: { done: number; total: number }) =>
        setProgress((p) => ({ ...p, done: data.done, total: data.total })),
    );
    window.electron.on(
      ELECTRON_COMMANDS.UPSCAYL_DONE,
      (_: unknown, output: string) => {
        logit("💯 UPSCAYL_DONE: ", output);
        if (modeRef.current === "images") finish(output);
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.FOLDER_UPSCAYL_DONE,
      (_: unknown, folder: string) => {
        logit("💯 FOLDER_UPSCAYL_DONE: ", folder);
        if (modeRef.current === "folder") finish(folder);
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.UPSCAYL_ERROR,
      (_: unknown, data: string) => {
        logit("❌ UPSCAYL_ERROR: ", data);
        finish(null, String(data));
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.UPSCAYL_WARNING,
      (_: unknown, data: string) => {
        logit("⚠️ UPSCAYL_WARNING: ", data);
        messagesRef.current.push(String(data));
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.METADATA_ERROR,
      (_: unknown, data: string) => {
        logit("❌ METADATA_ERROR: ", data);
        messagesRef.current.push(`Metadata couldn't be copied: ${data}`);
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.CUSTOM_MODEL_FILES_LIST,
      (_: unknown, data: string[]) => {
        logit("📜 CUSTOM_MODEL_FILES_LIST: ", data);
        setModelIds(data);
      },
    );
  }, []);

  const basePayload = () => ({
    model: settings.model,
    gpuId: settings.gpuId.length === 0 ? null : settings.gpuId,
    saveImageAs: settings.saveImageAs,
    scale: settings.scale,
    noImageProcessing: settings.noImageProcessing,
    compression: settings.compression.toString(),
    customWidth:
      settings.useCustomWidth && settings.customWidth > 0
        ? settings.customWidth.toString()
        : null,
    useCustomWidth: settings.useCustomWidth,
    tileSize: settings.tileSize,
    processingSpeed: settings.processingSpeed,
    ttaMode: settings.ttaMode,
    copyMetadata: settings.copyMetadata,
    minDimension: settings.minDimension,
    productFillPercent: settings.productFillPercent,
    merchantLimits: settings.merchantLimits,
    padToSquare: settings.padToSquare,
    maxLongestSide: settings.maxLongestSide,
  });

  /** Where outputs go: the chosen folder, or next to the originals. */
  const outputFor = (sourceFolder: string) =>
    settings.rememberOutputFolder && settings.savedOutputPath
      ? settings.savedOutputPath
      : sourceFolder;

  /**
   * Whether an image's output can keep its original name: only when it goes
   * to a different folder from the original, so the original can't be
   * overwritten. Matches folder upscales, which also keep names.
   */
  const keepsFileName = (sourceFolder: string) => {
    const norm = (p: string) =>
      p.replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
    return norm(outputFor(sourceFolder)) !== norm(sourceFolder);
  };

  const notify = (body: string) => {
    if (settings.turnOffNotifications) return;
    try {
      new Notification("Paramount Upscaler", { body });
    } catch {
      // Notifications unavailable; the results screen says it all anyway.
    }
  };

  const runImages = async (images: string[]) => {
    modeRef.current = "images";
    const pairs: { original: string; output: string }[] = [];
    for (let i = 0; i < images.length; i++) {
      if (stopRef.current) break;
      const image = images[i];
      setProgress({
        done: i,
        total: images.length,
        percent: "",
        current: masksRef.current[image]
          ? `${fileName(image)} · removing marked areas first`
          : fileName(image),
      });
      const result = await new Promise<{ output: string | null; error?: string }>(
        (resolve) => {
          pendingRef.current = resolve;
          const payload: ImageUpscaylPayload = {
            ...basePayload(),
            imagePath: replacementsRef.current[image] ?? image,
            outputPath: outputFor(getDirectoryFromPath(image)),
            overwrite: settings.overwrite,
            removeAreaMask: masksRef.current[image],
            keepFileName: keepsFileName(getDirectoryFromPath(image)),
          } as ImageUpscaylPayload;
          window.electron.send<ImageUpscaylPayload>(
            ELECTRON_COMMANDS.UPSCAYL,
            payload,
          );
        },
      );
      if (result.error) {
        messagesRef.current.push(`${fileName(image)}: ${result.error}`);
      }
      if (!stopRef.current || result.output) {
        pairs.push({ original: image, output: result.output ?? "" });
      }
    }
    setProgress((p) => ({ ...p, done: pairs.length }));
    const items: ResultItem[] = await window.electron.invoke(
      ELECTRON_COMMANDS.GET_RESULTS,
      { kind: "images", pairs },
    );
    const outputFolders = Array.from(
      new Set(
        items
          .filter((item) => item.output)
          .map((item) => getDirectoryFromPath(item.output as string)),
      ),
    );
    return { items, outputFolders };
  };

  /** No AI: re-save each image (format, quality, size rules) in turn. */
  const runConvert = async (images: string[]) => {
    const base = basePayload();
    const pairs: { original: string; output: string }[] = [];
    for (let i = 0; i < images.length; i++) {
      if (stopRef.current) break;
      const image = images[i];
      setProgress({
        done: i,
        total: images.length,
        percent: "",
        current: masksRef.current[image]
          ? `${fileName(image)} · removing marked areas first`
          : fileName(image),
      });
      const result: { output: string | null; error?: string } =
        await window.electron.invoke(ELECTRON_COMMANDS.CONVERT_IMAGE, {
          imagePath: replacementsRef.current[image] ?? image,
          outputPath: outputFor(getDirectoryFromPath(image)),
          saveImageAs: base.saveImageAs,
          compression: base.compression,
          overwrite: settings.overwrite,
          minDimension: base.minDimension,
          productFillPercent: base.productFillPercent,
          merchantLimits: base.merchantLimits,
          padToSquare: base.padToSquare,
          maxLongestSide: base.maxLongestSide,
          copyMetadata: settings.copyMetadata,
          removeAreaMask: masksRef.current[image],
          keepFileName: keepsFileName(getDirectoryFromPath(image)),
        } as ConvertImagePayload);
      if (result.error) {
        messagesRef.current.push(`${fileName(image)}: ${result.error}`);
      }
      pairs.push({ original: image, output: result.output ?? "" });
    }
    setProgress((p) => ({ ...p, done: pairs.length }));
    const items: ResultItem[] = await window.electron.invoke(
      ELECTRON_COMMANDS.GET_RESULTS,
      { kind: "images", pairs },
    );
    const outputFolders = Array.from(
      new Set(
        items
          .filter((item) => item.output)
          .map((item) => getDirectoryFromPath(item.output as string)),
      ),
    );
    return { items, outputFolders };
  };

  const runFolder = async (folder: string) => {
    modeRef.current = "folder";
    const base = basePayload();
    const outputParent = outputFor(folder);
    // Same naming as batch-upscayl.ts, so partial results can still be shown
    // if the run stops or fails part-way.
    const expectedFolder =
      outputParent +
      slash(outputParent) +
      `upscayl_${base.saveImageAs}_${base.model}_${
        base.useCustomWidth && base.customWidth
          ? `${base.customWidth}px`
          : `${base.scale}x`
      }`;
    setProgress({ done: 0, total: 0, percent: "", current: fileName(folder) });
    const result = await new Promise<{ output: string | null; error?: string }>(
      (resolve) => {
        pendingRef.current = resolve;
        window.electron.send<BatchUpscaylPayload>(
          ELECTRON_COMMANDS.FOLDER_UPSCAYL,
          {
            ...base,
            batchFolderPath: folder,
            outputPath: outputParent,
          } as BatchUpscaylPayload,
        );
      },
    );
    if (result.error) messagesRef.current.push(result.error);
    const outputFolder = result.output ?? expectedFolder;
    const items: ResultItem[] = await window.electron.invoke(
      ELECTRON_COMMANDS.GET_RESULTS,
      { kind: "folder", inputFolder: folder, outputFolder },
    );
    return { items, outputFolders: [outputFolder] };
  };

  /**
   * Runs the job. `masks` maps image paths to PNG data URLs marking areas
   * (logos) to remove before each image is processed.
   */
  const run = async (
    inputs: ResolvedInputs,
    masks: Record<string, string> = {},
    replacements: Record<string, string> = {},
  ): Promise<JobOutcome> => {
    masksRef.current = masks;
    replacementsRef.current = replacements;
    stopRef.current = false;
    messagesRef.current = [];
    setRunning(true);
    logit(
      "⚙️ Settings for this run: ",
      JSON.stringify({ ...basePayload(), inputs }),
    );
    try {
      let outcome: { items: ResultItem[]; outputFolders: string[] };
      const allImages = () => [
        ...inputs.images,
        ...inputs.folders.flatMap((folder) => folder.images),
      ];
      if (!settings.upscale) {
        outcome = await runConvert(allImages());
      } else if (
        inputs.folders.length === 1 &&
        inputs.images.length === 0 &&
        // The folder upscaler can't remove areas or swap in higher-res
        // images; go image by image then.
        Object.keys(masks).length === 0 &&
        Object.keys(replacements).length === 0
      ) {
        outcome = await runFolder(inputs.folders[0].path);
      } else {
        // Several folders, or a mix: expand folders into their images.
        const images = [
          ...inputs.images,
          ...inputs.folders.flatMap((folder) => folder.images),
        ];
        outcome = await runImages(images);
      }
      const stopped = stopRef.current;
      const ready = outcome.items.filter((i) => i.status !== "failed").length;
      notify(
        stopped
          ? `Stopped. ${ready} image${ready === 1 ? "" : "s"} finished.`
          : `${ready} image${ready === 1 ? " is" : "s are"} ready.`,
      );
      return {
        ...outcome,
        messages: [...messagesRef.current],
        stopped,
        kind: settings.upscale ? "upscale" : "convert",
      };
    } finally {
      modeRef.current = null;
      setRunning(false);
    }
  };

  const stop = () => {
    stopRef.current = true;
    window.electron.send(ELECTRON_COMMANDS.STOP);
    logit("🛑 Stopping");
    const pending = pendingRef.current;
    pendingRef.current = null;
    pending?.({ output: null });
  };

  return { run, stop, running, progress };
}
