import fs from "fs";
import { modelsPath } from "../utils/get-resource-paths";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import {
  savedCustomModelsPath,
  setChildProcesses,
  setStopped,
  stopped,
} from "../utils/config-variables";
import { getSingleImageArguments } from "../utils/get-arguments";
import logit from "../utils/logit";
import slash from "../utils/slash";
import { spawnUpscayl } from "../utils/spawn-upscayl";
import { parse } from "path";
import { getMainWindow } from "../main-window";
import { ImageUpscaylPayload } from "../../common/types/types";
import { ImageFormat } from "../types/types";
import showNotification from "../utils/show-notification";
import getFilenameFromPath from "../../common/get-file-name";
import decodePath from "../../common/decode-path";
import getDirectoryFromPath from "../../common/get-directory-from-path";
import { MODELS } from "../../common/models-list";
import { getPlatform } from "../utils/get-device-specs";
import { copyMetadata } from "../utils/copy-metadata";
import {
  applyProductFraming,
  isProductFramingEnabled,
} from "../utils/product-framing";
import { prepareImage, PreparedImage } from "../utils/prepare-input";
import { prepareWithAreaRemoved } from "../utils/remove-area";

const imageUpscayl = async (event, payload: ImageUpscaylPayload) => {
  const mainWindow = getMainWindow();

  if (!mainWindow) {
    logit("No main window found");
    return;
  }

  // GET VARIABLES
  const tileSize = payload.tileSize;
  const compression = payload.compression;
  const ttaMode = payload.ttaMode;
  const scale = payload.scale;
  const useCustomWidth = payload.useCustomWidth;
  const customWidth = useCustomWidth ? payload.customWidth : "";
  const model = payload.model as string;
  const gpuId = payload.gpuId as string;
  const saveImageAs = payload.saveImageAs as ImageFormat;
  const overwrite = payload.overwrite as boolean;
  const imagePath = decodePath(payload.imagePath);
  let inputDir = getDirectoryFromPath(imagePath);
  let outputDir = decodePath(payload.outputPath);
  const fileNameWithExt = getFilenameFromPath(imagePath);
  const fileName = parse(fileNameWithExt).name;

  // In a separate output folder, keep the original name (SKU.webp), the
  // same as folder upscales. Next to the original, add a suffix so the
  // original is never overwritten.
  const outFile = payload.keepFileName
    ? outputDir + slash + fileName + "." + saveImageAs
    : outputDir +
      slash +
      fileName +
      "_upscayl_" +
      (useCustomWidth ? `${customWidth}px_` : `${scale}x_`) +
      model +
      "." +
      saveImageAs;

  const isDefaultModel = model in MODELS;

  // Check if filename is too long
  if (outFile.length >= 255) {
    if (getPlatform() === "win") {
      logit("Filename too long for Windows.");
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        "The filename exceeds the maximum path length allowed by Windows. Please shorten the filename or choose a different save location.",
      );
    } else {
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_WARNING,
        "The output filename exceeds 255 characters, which is over the max path length allowed by Windows, though your OS supports it. Please consider shortening the filename next time.",
      );
    }
  }

  // UPSCALE
  // With areas to remove the output always differs, so never reuse one.
  // A plain name doesn't record the size or model, so an existing file may
  // be from other settings: always redo it, as folder upscales do.
  if (
    fs.existsSync(outFile) &&
    !overwrite &&
    !payload.removeAreaMask &&
    !payload.keepFileName
  ) {
    // If already upscayled, just output that file
    logit("✅ Already upscayled at: ", outFile);
    mainWindow.webContents.send(ELECTRON_COMMANDS.UPSCAYL_DONE, outFile);
  } else {
    logit(
      "✅ Upscayl Variables: ",
      JSON.stringify({
        model,
        gpuId,
        saveImageAs,
        inputDir,
        fileNameWithExt,
        outputDir,
        outFile,
        fileName,
        scale,
        compression,
        customWidth,
        useCustomWidth,
        tileSize,
      }),
    );
    // upscayl-bin can't read some formats (AVIF): decode those to a temp PNG.
    let prepared: PreparedImage | null = null;
    const sourcePath =
      decodeURIComponent(inputDir) + slash + decodeURIComponent(fileNameWithExt);
    if (payload.removeAreaMask) {
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_PROGRESS,
        "Removing marked areas before upscaling",
      );
      try {
        prepared = await prepareWithAreaRemoved(sourcePath, payload.removeAreaMask);
      } catch (error) {
        logit("❌ Could not remove marked area: ", error);
        mainWindow.webContents.send(
          ELECTRON_COMMANDS.UPSCAYL_ERROR,
          `Could not remove the marked area from ${fileNameWithExt}: ${error}`,
        );
        return;
      }
    }
    try {
      prepared = prepared ?? (await prepareImage(sourcePath));
    } catch (error) {
      logit("❌ Could not read image: ", error);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        `Could not read ${fileNameWithExt}: ${error}`,
      );
      return;
    }
    const upscayl = spawnUpscayl(
      getSingleImageArguments({
        inputDir: prepared.inputDir,
        fileNameWithExt: prepared.fileNameWithExt,
        outFile,
        modelsPath: isDefaultModel
          ? modelsPath
          : (savedCustomModelsPath ?? modelsPath),
        model,
        scale,
        gpuId,
        saveImageAs,
        customWidth,
        compression,
        tileSize,
        processingSpeed: payload.processingSpeed,
        ttaMode,
      }),
      logit,
    );

    setChildProcesses(upscayl);

    setStopped(false);
    let failed = false;

    const onData = (data: string) => {
      logit(data.toString());
      mainWindow.setProgressBar(parseFloat(data.slice(0, data.length)) / 100);
      data = data.toString();
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_PROGRESS,
        data.toString(),
      );
      if (data.includes("Error") || data.includes("failed")) {
        upscayl.kill();
        failed = true;
        onError(data);
      } else if (data.includes("Resizing")) {
        mainWindow.webContents.send(ELECTRON_COMMANDS.SCALING_AND_CONVERTING);
      }
    };
    const onError = (data) => {
      if (!mainWindow) return;
      mainWindow.setProgressBar(-1);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        data.toString(),
      );
      failed = true;
      upscayl.kill();
      return;
    };
    const onClose = async () => {
      prepared?.cleanup();
      if (!failed && !stopped) {
        logit("💯 Done upscaling");
        // Free up memory
        upscayl.kill();
        mainWindow.setProgressBar(-1);
        if (isProductFramingEnabled(payload)) {
          logit("🖼️ Applying minimum size / product fill...");
          try {
            const result = await applyProductFraming(outFile, payload);
            logit("✅ Framing result: ", JSON.stringify(result));
            if (result.warnings.length > 0) {
              mainWindow.webContents.send(
                ELECTRON_COMMANDS.UPSCAYL_WARNING,
                result.warnings.join("\n"),
              );
            }
          } catch (error) {
            logit("❌ Error applying framing: ", error);
            mainWindow.webContents.send(
              ELECTRON_COMMANDS.UPSCAYL_WARNING,
              `The image was upscayled, but the minimum size / product fill could not be applied: ${error}`,
            );
          }
        }
        if (payload.copyMetadata) {
          logit("🏷️ Copying metadata...");
          try {
            await copyMetadata(imagePath, outFile);
            logit("✅ Metadata copied to: ", outFile);
          } catch (error) {
            logit("❌ Error copying metadata: ", error);
            mainWindow.webContents.send(
              ELECTRON_COMMANDS.METADATA_ERROR,
              error,
            );
          }
        }
        mainWindow.webContents.send(ELECTRON_COMMANDS.UPSCAYL_DONE, outFile);
        // No per-image notification: the app notifies once when a whole
        // job (one or many images) is finished.
      }
    };

    upscayl.process.stderr.on("data", onData);
    upscayl.process.on("error", onError);
    upscayl.process.on("close", onClose);
  }
};

export default imageUpscayl;
