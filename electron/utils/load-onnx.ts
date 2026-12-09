import type * as Ort from "onnxruntime-node";

let cached: typeof Ort | null = null;

/**
 * Loads onnxruntime-node the first time logo removal or text detection is
 * used, not when the app starts. Its npm package has no build for every
 * platform (no Intel Mac build, for one), and a failed load at startup would
 * stop the whole app from opening. Loaded here, only that feature fails.
 */
export const loadOnnx = (): typeof Ort => {
  if (!cached) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      cached = require("onnxruntime-node") as typeof Ort;
    } catch (error) {
      throw new Error(
        `Logo removal isn't available on this computer (${process.platform} ${process.arch}). ${error}`,
      );
    }
  }
  return cached;
};
