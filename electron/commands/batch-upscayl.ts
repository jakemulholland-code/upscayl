import fs from "fs";
import { getMainWindow } from "../main-window";
import {
  childProcesses,
  savedCustomModelsPath,
  setStopped,
  stopped,
} from "../utils/config-variables";
import logit from "../utils/logit";
import { spawnUpscayl } from "../utils/spawn-upscayl";
import { getBatchArguments } from "../utils/get-arguments";
import slash from "../utils/slash";
import { modelsPath } from "../utils/get-resource-paths";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import { BatchUpscaylPayload } from "../../common/types/types";
import showNotification from "../utils/show-notification";
import { MODELS } from "../../common/models-list";
import { copyMetadata } from "../utils/copy-metadata";
import {
  applyProductFraming,
  FRAMING_EXTENSIONS,
  isProductFramingEnabled,
} from "../utils/product-framing";
import { INPUT_EXTENSIONS, prepareFolder } from "../utils/prepare-input";

const BATCH_IMAGE_EXTENSIONS = INPUT_EXTENSIONS;

const batchUpscayl = async (event, payload: BatchUpscaylPayload) => {
  const mainWindow = getMainWindow();
  if (!mainWindow) return;

  const tileSize = payload.tileSize;
  const compression = payload.compression;
  const ttaMode = payload.ttaMode;
  const scale = payload.scale;
  const useCustomWidth = payload.useCustomWidth;
  const customWidth = useCustomWidth ? payload.customWidth : "";
  const model = payload.model;
  const gpuId = payload.gpuId;
  const saveImageAs = payload.saveImageAs;
  // GET THE IMAGE DIRECTORY
  let inputDir = decodeURIComponent(payload.batchFolderPath);
  // GET THE OUTPUT DIRECTORY
  let outputFolderPath = decodeURIComponent(payload.outputPath);
  const outputFolderName = `upscayl_${saveImageAs}_${model}_${
    useCustomWidth ? `${customWidth}px` : `${scale}x`
  }`;
  outputFolderPath += slash + outputFolderName;
  // CREATE THE OUTPUT DIRECTORY
  if (!fs.existsSync(outputFolderPath)) {
    fs.mkdirSync(outputFolderPath, { recursive: true });
  }

  const isDefaultModel = model in MODELS;

  // upscayl-bin can't read some formats (AVIF). If the folder has any, run
  // on a temporary copy where those are decoded to PNG.
  let staged: Awaited<ReturnType<typeof prepareFolder>>;
  try {
    staged = await prepareFolder(inputDir);
  } catch (error) {
    logit("❌ Could not prepare folder: ", error);
    mainWindow.webContents.send(
      ELECTRON_COMMANDS.UPSCAYL_ERROR,
      `Could not read the images in ${inputDir}: ${error}`,
    );
    return;
  }

  // UPSCALE
  const upscayl = spawnUpscayl(
    getBatchArguments({
      inputDir: staged.inputDir,
      outputDir: outputFolderPath,
      modelsPath: isDefaultModel
        ? modelsPath
        : (savedCustomModelsPath ?? modelsPath),
      model,
      gpuId,
      saveImageAs,
      scale,
      customWidth,
      compression,
      tileSize,
      processingSpeed: payload.processingSpeed,
      ttaMode,
    }),
    logit,
  );

  childProcesses.push(upscayl);

  setStopped(false);
  let failed = false;
  // Errors for individual images. These no longer stop the whole batch:
  // one unreadable file shouldn't throw away hundreds of finished images.
  const imageErrors: string[] = [];
  // Notes from the minimum size / product fill step (non-plain backgrounds,
  // images that had to be enlarged, etc.).
  const framingWarnings: string[] = [];

  // Count images in the folder so progress can be shown as "done / total".
  let totalImages = 0;
  try {
    totalImages = fs
      .readdirSync(inputDir)
      .filter((file) =>
        BATCH_IMAGE_EXTENSIONS.includes(
          file.split(".").pop()?.toLowerCase() ?? "",
        ),
      ).length;
  } catch (error) {
    logit("⚠️ Could not count images in folder: ", error);
  }
  let completedImages = 0;
  const sendCount = () =>
    mainWindow.webContents.send(ELECTRON_COMMANDS.FOLDER_UPSCAYL_COUNT, {
      done: completedImages,
      total: totalImages,
    });
  sendCount();

  // stderr arrives in arbitrary chunks: one chunk can hold several lines, and
  // a line can be split across chunks. Buffer it and handle whole lines only,
  // so every "Successful" line is counted exactly once.
  let lineBuffer = "";

  const onLine = (line: string) => {
    if (!mainWindow || line.length === 0) return;
    if (line.includes("Successful")) {
      completedImages++;
      sendCount();
      return;
    }
    if (line.includes("Error") || line.includes("failed")) {
      logit("❌ ", line);
      imageErrors.push(line);
      return;
    }
    mainWindow.webContents.send(ELECTRON_COMMANDS.FOLDER_UPSCAYL_PROGRESS, line);
    if (line.includes("Resizing")) {
      mainWindow.webContents.send(ELECTRON_COMMANDS.SCALING_AND_CONVERTING);
    }
  };

  const onData = (data: any) => {
    lineBuffer += data.toString();
    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = lines.pop() ?? "";
    lines.forEach((line) => onLine(line.trim()));
  };
  const onError = (data: any) => {
    if (!mainWindow) return;
    mainWindow.setProgressBar(-1);
    mainWindow.webContents.send(
      ELECTRON_COMMANDS.FOLDER_UPSCAYL_PROGRESS,
      data.toString(),
    );
    failed = true;
    upscayl.kill();
    mainWindow &&
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        `Error upscaling images! ${data}`,
      );
    return;
  };
  const onClose = async (code: number | null, signal: string | null) => {
    staged.cleanup();
    if (!mainWindow) return;
    if (lineBuffer.trim()) onLine(lineBuffer.trim());
    lineBuffer = "";
    logit(
      `🏁 Batch finished: ${completedImages}/${totalImages} images, ${imageErrors.length} errors, exit code ${code}, signal ${signal}`,
    );
    // The upscaler process died part-way (e.g. ran out of GPU memory or the
    // driver reset). Previously this was reported as a success.
    if (!failed && !stopped && code !== 0) {
      failed = true;
      mainWindow.setProgressBar(-1);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        `The upscaler stopped unexpectedly after ${completedImages} of ${totalImages} images (exit code ${code ?? signal}). The finished images are in ${outputFolderPath}. Try a smaller tile size, then run the batch again on the remaining images.`,
      );
      showNotification(
        "Upscayl stopped",
        `Stopped after ${completedImages} of ${totalImages} images.`,
      );
      return;
    }
    if (!failed && !stopped) {
      logit("💯 Done upscaling");
      upscayl.kill();
      if (isProductFramingEnabled(payload)) {
        logit("🖼️ Applying minimum size / product fill to batch...");
        let files: string[] = [];
        try {
          files = fs
            .readdirSync(outputFolderPath)
            .filter((file) =>
              FRAMING_EXTENSIONS.includes(
                file.split(".").pop()?.toLowerCase() ?? "",
              ),
            );
        } catch (error) {
          logit("❌ Could not read output folder for framing: ", error);
        }
        for (let i = 0; i < files.length; i++) {
          if (stopped) break;
          const outFile = outputFolderPath + slash + files[i];
          mainWindow.webContents.send(
            ELECTRON_COMMANDS.FOLDER_UPSCAYL_PROGRESS,
            `Framing images ${i + 1}/${files.length}`,
          );
          try {
            const result = await applyProductFraming(outFile, payload);
            logit("✅ Framing result: ", files[i], JSON.stringify(result));
            framingWarnings.push(...result.warnings);
          } catch (error) {
            logit("❌ Error applying framing: ", files[i], error);
            framingWarnings.push(`${files[i]}: ${error}`);
          }
        }
      }
      if (payload.copyMetadata) {
        logit("🏷️ Copying metadata...");
        try {
          const files = fs.readdirSync(outputFolderPath);
          for (const file of files) {
            const outFile = outputFolderPath + slash + file;
            const originalFile = inputDir + slash + file;
            if (fs.existsSync(outFile) && fs.existsSync(originalFile)) {
                try {
                  await copyMetadata(inputDir, outFile);
                  logit("✅ Metadata copied to: ", outFile);
                } catch (error) {
                  logit("❌ Error copying metadata: ", error);
                  mainWindow.webContents.send(
                    ELECTRON_COMMANDS.METADATA_ERROR,
                    error,
                  );
                } 
            }
          }
        } catch (err) {
          logit("❌ Error in batch metadata copy: ", err);
        }
      }
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.FOLDER_UPSCAYL_DONE,
        outputFolderPath,
      );
      if (framingWarnings.length > 0) {
        mainWindow.webContents.send(
          ELECTRON_COMMANDS.UPSCAYL_WARNING,
          `${framingWarnings.length} image(s) need attention after framing. Check the logs in Settings for the full list. First: ${framingWarnings[0]}`,
        );
      }
      if (imageErrors.length === 0) {
        showNotification("Paramount Upscaler", "Your images are ready.");
      } else {
        mainWindow.webContents.send(
          ELECTRON_COMMANDS.UPSCAYL_WARNING,
          `${imageErrors.length} image(s) could not be upscayled. Check the logs in Settings for details. First error: ${imageErrors[0]}`,
        );
        showNotification(
          "Upscayled",
          `Images are ready, but ${imageErrors.length} could not be processed.`,
        );
      }
    } else {
      upscayl.kill();
    }
  };
  upscayl.process.stderr.on("data", onData);
  upscayl.process.on("error", onError);
  upscayl.process.on("close", onClose);
};

export default batchUpscayl;
