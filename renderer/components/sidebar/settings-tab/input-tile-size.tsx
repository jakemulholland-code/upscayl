import { translationAtom } from "@/atoms/translations-atom";
import { tileSizeAtom } from "@/atoms/user-settings-atom";
import { useAtom, useAtomValue } from "jotai";
import React from "react";

// upscayl-bin rejects anything below this ("Invalid tile size!").
const MIN_TILE_SIZE = 32;

export function InputTileSize() {
  const [tileSize, setTileSize] = useAtom(tileSizeAtom);
  const t = useAtomValue(translationAtom);

  const tooSmall = !!tileSize && tileSize > 0 && tileSize < MIN_TILE_SIZE;

  return (
    <div>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">
          {t("SETTINGS.CUSTOM_TILE_SIZE.TITLE")}
        </p>
        <p className="text-xs text-base-content/80">
          <br />
          {t("SETTINGS.CUSTOM_TILE_SIZE.DESCRIPTION")}
        </p>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="number"
          min={0}
          value={tileSize ?? ""}
          onChange={(e) => {
            const value = parseInt(e.currentTarget.value);
            // Empty or invalid = auto. (This used to also delete the
            // unrelated "customWidth" setting from storage.)
            setTileSize(Number.isNaN(value) || value <= 0 ? null : value);
          }}
          placeholder="0 = Auto"
          className="input input-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>
      {tooSmall && (
        <p className="mt-1 text-xs text-warning">
          {t("SETTINGS.CUSTOM_TILE_SIZE.TOO_SMALL")}
        </p>
      )}
    </div>
  );
}
