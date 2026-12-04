import React from "react";
import { ArrowLeftIcon, SettingsIcon } from "lucide-react";
import { ParamountLogo } from "./paramount-logo";

export function TopBar({
  version,
  onSettings,
  inSettings,
}: {
  version: string;
  onSettings: () => void;
  inSettings: boolean;
}) {
  return (
    <header className="flex h-[64px] shrink-0 items-center justify-between border-b border-pd-line bg-white px-6">
      <div className="flex items-center gap-4">
        <ParamountLogo className="h-[30px] w-auto text-pd-ink" />
        <span className="h-6 w-px bg-pd-line" aria-hidden="true" />
        <span className="pd-kicker">Image upscaler</span>
        <span className="pd-dot" aria-hidden="true" />
      </div>
      <div className="flex items-center gap-3">
        {version && (
          <span className="text-[0.66rem] text-pd-muted2">v{version}</span>
        )}
        <button className="pd-btn-secondary" onClick={onSettings}>
          {inSettings ? (
            <>
              <ArrowLeftIcon className="h-3.5 w-3.5" /> Back
            </>
          ) : (
            <>
              <SettingsIcon className="h-3.5 w-3.5" /> Settings
            </>
          )}
        </button>
      </div>
    </header>
  );
}
