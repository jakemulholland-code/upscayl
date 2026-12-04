import React from "react";
import { ArrowLeftIcon, MoonIcon, SettingsIcon, SunIcon } from "lucide-react";
import { ParamountLogo } from "./paramount-logo";
import { useTheme } from "./use-theme";

/** Flips between light and dark (from whatever is showing now). */
function ThemeToggle() {
  const { resolved, setMode } = useTheme();
  const dark = resolved === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      className="pd-btn-secondary !px-2.5"
      onClick={() => setMode(dark ? "light" : "dark")}
      aria-label={label}
      data-tooltip-id="tooltip"
      data-tooltip-content={label}
    >
      {dark ? (
        <SunIcon className="h-4 w-4" />
      ) : (
        <MoonIcon className="h-4 w-4" />
      )}
    </button>
  );
}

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
    <header className="flex h-[74px] shrink-0 items-center justify-between border-b border-pd-line bg-pd-card px-6">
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
        <ThemeToggle />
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
