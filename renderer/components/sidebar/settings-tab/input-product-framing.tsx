import {
  maxLongestSideAtom,
  merchantLimitsAtom,
  minDimensionAtom,
  padToSquareAtom,
  productFillPercentAtom,
} from "@/atoms/user-settings-atom";
import { translationAtom } from "@/atoms/translations-atom";
import { useAtom, useAtomValue } from "jotai";
import React from "react";

const DEFAULT_MIN_DIMENSION = 500;
const DEFAULT_PRODUCT_FILL = 75;

const inputClass =
  "input input-primary h-7 w-24 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

export function InputProductFraming() {
  const [minDimension, setMinDimension] = useAtom(minDimensionAtom);
  const [productFill, setProductFill] = useAtom(productFillPercentAtom);
  const [merchantLimits, setMerchantLimits] = useAtom(merchantLimitsAtom);
  const [maxSide, setMaxSide] = useAtom(maxLongestSideAtom);
  const [padToSquare, setPadToSquare] = useAtom(padToSquareAtom);
  const t = useAtomValue(translationAtom);

  return (
    <div className="flex flex-col gap-4">
      {/* MINIMUM SIZE */}
      <div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            {t("SETTINGS.PRODUCT_FRAMING.MIN_SIZE_TITLE")}
          </p>
          <p className="text-xs text-base-content/80">
            {t("SETTINGS.PRODUCT_FRAMING.MIN_SIZE_DESCRIPTION")}
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="toggle"
            checked={minDimension > 0}
            onChange={() =>
              setMinDimension(minDimension > 0 ? 0 : DEFAULT_MIN_DIMENSION)
            }
          />
          <input
            type="number"
            value={minDimension > 0 ? minDimension : ""}
            disabled={minDimension <= 0}
            onChange={(e) => {
              const value = parseInt(e.currentTarget.value);
              setMinDimension(Number.isFinite(value) && value > 0 ? value : 0);
            }}
            step="1"
            min="1"
            className={inputClass}
          />
          <span className="text-xs">px</span>
        </div>
      </div>

      {/* MAXIMUM SIZE */}
      <div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium uppercase">Maximum size</p>
          <p className="text-xs text-base-content/80">
            Shrinks any output whose longest side is bigger than this (never
            below the minimum size). Applies to every run.
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="toggle"
            checked={maxSide > 0}
            onChange={() => setMaxSide(maxSide > 0 ? 0 : 2000)}
          />
          <input
            type="number"
            value={maxSide > 0 ? maxSide : ""}
            disabled={maxSide <= 0}
            onChange={(e) => {
              const value = parseInt(e.currentTarget.value);
              setMaxSide(Number.isFinite(value) && value > 0 ? value : 0);
            }}
            step="1"
            min="1"
            className={inputClass}
          />
          <span className="text-xs">px</span>
        </div>
      </div>

      {/* PRODUCT FILL */}
      <div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            {t("SETTINGS.PRODUCT_FRAMING.FILL_TITLE")}
          </p>
          <p className="text-xs text-base-content/80">
            {t("SETTINGS.PRODUCT_FRAMING.FILL_DESCRIPTION")}
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="toggle"
            checked={productFill > 0}
            onChange={() =>
              setProductFill(productFill > 0 ? 0 : DEFAULT_PRODUCT_FILL)
            }
          />
          <input
            type="number"
            value={productFill > 0 ? productFill : ""}
            disabled={productFill <= 0}
            onChange={(e) => {
              const value = parseInt(e.currentTarget.value);
              setProductFill(
                Number.isFinite(value) && value > 0 ? Math.min(100, value) : 0,
              );
            }}
            step="1"
            min="10"
            max="100"
            className={inputClass}
          />
          <span className="text-xs">%</span>
        </div>
      </div>

      {/* PAD TO SQUARE */}
      <div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium uppercase">Pad to square</p>
          <p className="text-xs text-base-content/80">
            Centres non-square images on a white square canvas (the size of
            the longest side) after upscaling, before the minimum size is
            applied. Images already framed by Product fill are left as they are.
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="toggle"
            checked={padToSquare}
            onChange={() => setPadToSquare(!padToSquare)}
          />
        </div>
      </div>

      {/* MERCHANT CENTER LIMITS */}
      <div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium uppercase">
            Keep within Google Merchant Center limits
          </p>
          <p className="text-xs text-base-content/80">
            Google rejects images over 64 megapixels or 16 MB. Larger outputs
            are compressed, then shrunk if needed, never below the minimum
            size. Applies to every upscale, even with Product ready off.
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="toggle"
            checked={merchantLimits}
            onChange={() => setMerchantLimits(!merchantLimits)}
          />
          <span className="text-xs">64 MP · 16 MB</span>
        </div>
      </div>
    </div>
  );
}
