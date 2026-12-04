import { translationAtom } from "@/atoms/translations-atom";
import { processingSpeedAtom } from "@/atoms/user-settings-atom";
import { useAtom, useAtomValue } from "jotai";
import React from "react";

const SPEEDS = ["fast", "balanced", "safe"] as const;

export function SelectProcessingSpeed() {
  const [processingSpeed, setProcessingSpeed] = useAtom(processingSpeedAtom);
  const t = useAtomValue(translationAtom);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">
        {t("SETTINGS.PROCESSING_SPEED.TITLE")}
      </p>
      <p className="text-xs text-base-content/80">
        {t("SETTINGS.PROCESSING_SPEED.DESCRIPTION")}
      </p>
      <div className="flex flex-wrap gap-2">
        {SPEEDS.map((speed) => (
          <button
            key={speed}
            className={`btn btn-sm ${
              processingSpeed === speed ? "btn-accent" : "btn-primary"
            }`}
            onClick={() => setProcessingSpeed(speed)}
          >
            {t(
              `SETTINGS.PROCESSING_SPEED.${speed.toUpperCase() as "FAST" | "BALANCED" | "SAFE"}`,
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
