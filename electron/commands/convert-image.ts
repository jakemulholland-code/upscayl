import fs from "fs";
import path from "path";
import sharp from "sharp";
import { ConvertImagePayload } from "../../common/types/types";
import decodePath from "../../common/decode-path";
import logit from "../utils/logit";
import { applyProductFraming } from "../utils/product-framing";
import { copyMetadata } from "../utils/copy-metadata";
import { removeMarkedArea } from "../utils/remove-area";

sharp.cache(false);

/**
 * Converts or compresses one image without AI upscaling: re-saves it in the
 * chosen format and quality, applying the same size rules (product fill,
 * minimum and maximum size, Merchant Center limits) as upscaled images.
 * Never overwrites the original: next to it, outputs get a "_converted"
 * suffix; in a separate output folder they keep the original name.
 */
const convertImage = async (
  _event: unknown,
  payload: ConvertImagePayload,
): Promise<{ output: string | null; error?: string }> => {
  const imagePath = decodePath(payload.imagePath);
  const outputDir = decodePath(payload.outputPath);
  const format = payload.saveImageAs === "jpeg" ? "jpg" : payload.saveImageAs;
  const outFile = path.join(
    outputDir,
    payload.keepFileName
      ? `${path.parse(imagePath).name}.${format}`
      : `${path.parse(imagePath).name}_converted.${format}`,
  );

  if (
    fs.existsSync(outFile) &&
    !payload.overwrite &&
    !payload.removeAreaMask &&
    !payload.keepFileName
  ) {
    logit("✅ Already converted at: ", outFile);
    return { output: outFile };
  }

  try {
    logit("🔁 Converting: ", JSON.stringify({ ...payload, imagePath, outFile }));
    // Decode once (applying EXIF rotation) into a lossless buffer, so the
    // only lossy step is the final save.
    const source =
      (payload.removeAreaMask
        ? await removeMarkedArea(imagePath, payload.removeAreaMask)
        : null) ??
      (await sharp(imagePath).rotate().png({ compressionLevel: 0 }).toBuffer());
    await fs.promises.mkdir(outputDir, { recursive: true });
    const result = await applyProductFraming(
      outFile,
      {
        minDimension: payload.minDimension,
        productFillPercent: payload.productFillPercent,
        padToSquare: payload.padToSquare,
        compression: payload.compression,
        merchantLimits: payload.merchantLimits,
        maxLongestSide: payload.maxLongestSide,
      },
      source,
    );
    logit("✅ Converted: ", outFile, JSON.stringify(result));
    if (payload.copyMetadata) {
      try {
        await copyMetadata(imagePath, outFile);
      } catch (error) {
        logit("❌ Error copying metadata: ", error);
      }
    }
    return { output: outFile };
  } catch (error) {
    logit("❌ Conversion failed: ", imagePath, error);
    return { output: null, error: String(error) };
  }
};

export default convertImage;
