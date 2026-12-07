import { join, dirname, resolve } from "path";
import { getPlatform } from "./get-device-specs";
import isDev from "electron-is-dev";
import { app } from "electron";

/**
 * appRootDir is the resources directory inside the unpacked electron app temp directory.
 * resources contains app.asar file, that contains the main and renderer files.
 * We're putting resources/{os}/bin from project inside resources/bin of electron.
 * Same for the models directory as well.
 */
const appRootDir = app.getAppPath();

const binariesPath = isDev
  ? join(appRootDir, "resources", getPlatform()!, "bin")
  : join(dirname(appRootDir), "bin");

const execPath = resolve(join(binariesPath, `./upscayl-bin`));

const modelsPath = isDev
  ? resolve(join(appRootDir, "resources", "models"))
  : resolve(join(dirname(appRootDir), "models"));

/** The LaMa model used to remove marked areas (logos) before upscaling. */
const inpaintModelPath = isDev
  ? resolve(join(appRootDir, "resources", "inpaint", "lama_fp32.onnx"))
  : resolve(join(dirname(appRootDir), "inpaint", "lama_fp32.onnx"));

/** PaddleOCR text detector used to suggest logos and labels to remove. */
const textDetectionModelPath = isDev
  ? resolve(join(appRootDir, "resources", "inpaint", "text_det.onnx"))
  : resolve(join(dirname(appRootDir), "inpaint", "text_det.onnx"));

export { execPath, modelsPath, inpaintModelPath, textDetectionModelPath };
