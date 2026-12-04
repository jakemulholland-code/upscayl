"use client";
import React, { useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import {
  compressionAtom,
  customModelsPathAtom,
  gpuIdAtom,
  saveImageAsAtom,
  scaleAtom,
} from "@/atoms/user-settings-atom";
import { logAtom } from "@/atoms/log-atom";
import SelectModelDialog from "../sidebar/upscayl-tab/select-model-dialog";
import { SelectImageFormat } from "../sidebar/settings-tab/select-image-format";
import CopyMetadataToggle from "../sidebar/settings-tab/copy-metadata-toggle";
import { SelectImageScale } from "../sidebar/settings-tab/select-image-scale";
import { InputCustomResolution } from "../sidebar/settings-tab/input-custom-resolution";
import { InputProductFraming } from "../sidebar/settings-tab/input-product-framing";
import { InputCompression } from "../sidebar/settings-tab/input-compression";
import { SaveOutputFolderToggle } from "../sidebar/settings-tab/save-output-folder-toggle";
import OverwriteToggle from "../sidebar/settings-tab/overwrite-toggle";
import TurnOffNotificationsToggle from "../sidebar/settings-tab/turn-off-notifications-toggle";
import { InputGpuId } from "../sidebar/settings-tab/input-gpu-id";
import { InputTileSize } from "../sidebar/settings-tab/input-tile-size";
import { SelectProcessingSpeed } from "../sidebar/settings-tab/select-processing-speed";
import TTAModeToggle from "../sidebar/settings-tab/tta-mode-toggle";
import { CustomModelsFolderSelect } from "../sidebar/settings-tab/select-custom-models-folder";
import LanguageSwitcher from "../sidebar/settings-tab/language-switcher";
import { LogArea } from "../sidebar/settings-tab/log-area";
import SystemInfo from "../sidebar/settings-tab/system-info";
import { ResetSettingsButton } from "../sidebar/settings-tab/reset-settings-button";
import { ImageFormat } from "@/lib/valid-formats";
import { ParamountLogo } from "./paramount-logo";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { ThemeMode } from "@/atoms/user-settings-atom";
import { useTheme } from "./use-theme";
import { PresetManager } from "./preset-manager";
import { upscaleEnabledAtom } from "@/atoms/user-settings-atom";

const FORK_URL = "https://github.com/jakemulholland-code/upscayl";

function Panel({
  name,
  description,
  children,
}: {
  name: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pd-panel overflow-hidden">
      <header className="border-b border-pd-line px-7 py-5">
        <p className="pd-display text-[1.3rem]">
          {name}
        </p>
        {description && (
          <p className="mt-1 text-xs text-pd-muted">{description}</p>
        )}
      </header>
      <div className="flex flex-col gap-6 px-7 py-6">{children}</div>
    </section>
  );
}

const THEME_OPTIONS: { value: ThemeMode; label: string; Icon: typeof SunIcon }[] = [
  { value: "system", label: "System", Icon: MonitorIcon },
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

function UpscaleToggle() {
  const [upscale, setUpscale] = useAtom(upscaleEnabledAtom);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium uppercase">AI upscaling</p>
      <p className="text-xs text-base-content/80">
        Turn off to only convert, compress or resize images (no AI, much
        faster). Scale and model are ignored while it&apos;s off.
      </p>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="checkbox"
          className="toggle"
          checked={upscale}
          onChange={() => setUpscale(!upscale)}
        />
        <span className="text-xs">{upscale ? "On" : "Off"}</span>
      </div>
    </div>
  );
}

function AppearanceChoice() {
  const { mode, setMode } = useTheme();
  return (
    <div className="flex flex-wrap gap-2">
      {THEME_OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          className={`pd-chip ${mode === value ? "pd-chip-on" : ""}`}
          onClick={() => setMode(value)}
          aria-pressed={mode === value}
        >
          <Icon className="h-3.5 w-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}

export function SettingsScreen({ version }: { version: string }) {
  const [saveImageAs, setSaveImageAs] = useAtom(saveImageAsAtom);
  const [scale, setScale] = useAtom(scaleAtom);
  const [compression, setCompression] = useAtom(compressionAtom);
  const [gpuId, setGpuId] = useAtom(gpuIdAtom);
  const [customModelsPath, setCustomModelsPath] = useAtom(customModelsPathAtom);
  const logData = useAtomValue(logAtom);
  const [isCopied, setIsCopied] = useState(false);

  const setFormat = (format: string) => setSaveImageAs(format as ImageFormat);

  return (
    <div className="flex-1 overflow-y-auto bg-pd-surface3">
      <div className="mx-auto flex max-w-[860px] flex-col gap-6 px-6 py-10">
        <div>
          <div className="pd-kicker flex items-center gap-2">
            Settings
          </div>
          <h1 className="pd-display mt-3 text-[2.8rem]">
            Fine-Tune Your{" "}
            <span className="text-pd-teal-dark">Output</span>
          </h1>
          <p className="mt-2 max-w-[620px] text-sm font-normal text-pd-muted">
            Everything here is remembered between sessions. The options on
            the start screen are shortcuts to the most used ones.
          </p>
        </div>

        <Panel
          name="Presets"
          description="Saved combinations of the options below. Pick one on the start screen, or here. Changing an option by hand shows as Custom until you save it."
        >
          <PresetManager />
        </Panel>

        <Panel
          name="Product ready"
          description="Size limits and product framing. Minimum size and fill are used when Product ready is on."
        >
          <InputProductFraming />
        </Panel>

        <Panel name="Model" description="The AI model used for upscaling.">
          <SelectModelDialog />
        </Panel>

        <Panel name="Output">
          <UpscaleToggle />
          <SelectImageFormat
            batchMode={false}
            saveImageAs={saveImageAs}
            setExportType={setFormat}
          />
          <CopyMetadataToggle
            saveImageAs={saveImageAs}
            setExportType={setFormat}
          />
          <SelectImageScale scale={scale} setScale={setScale} />
          <InputCustomResolution />
          <InputCompression
            compression={compression}
            handleCompressionChange={(e) => setCompression(e.target.value)}
          />
        </Panel>

        <Panel name="Behaviour">
          <SaveOutputFolderToggle />
          <OverwriteToggle />
          <TurnOffNotificationsToggle />
        </Panel>

        <Panel
          name="Performance"
          description="Change these if upscaling fails, is slow, or shows blocky patches."
        >
          <InputGpuId
            gpuId={gpuId}
            handleGpuIdChange={(e) => {
              setGpuId(e.target.value);
              localStorage.setItem("gpuId", e.target.value);
            }}
          />
          <InputTileSize />
          <SelectProcessingSpeed />
          <TTAModeToggle />
          <CustomModelsFolderSelect
            customModelsPath={customModelsPath}
            setCustomModelsPath={setCustomModelsPath}
          />
        </Panel>

        <Panel
          name="Appearance"
          description="Light or dark mode. System follows your Windows setting."
        >
          <AppearanceChoice />
        </Panel>

        <Panel name="Language">
          <LanguageSwitcher />
        </Panel>

        <Panel name="Diagnostics">
          <LogArea
            copyOnClickHandler={() => {
              navigator.clipboard.writeText(logData.join("\n"));
              setIsCopied(true);
              setTimeout(() => setIsCopied(false), 2000);
            }}
            isCopied={isCopied}
            logData={logData}
          />
          <SystemInfo />
          <ResetSettingsButton />
        </Panel>

        {/* ABOUT — the AGPL credit and source link must stay. */}
        <section className="flex flex-wrap items-center justify-between gap-4 border-t border-pd-line pt-6 text-[0.7rem] text-pd-muted2">
          <div className="flex items-center gap-3">
            <ParamountLogo className="h-6 w-auto text-pd-ink opacity-55" />
            <span>Paramount Upscaler {version && `v${version}`}</span>
          </div>
          <p className="max-w-[420px] text-right leading-relaxed">
            Based on{" "}
            <a
              className="font-bold text-pd-link hover:underline"
              href="https://github.com/upscayl/upscayl"
              target="_blank"
              rel="noopener"
            >
              Upscayl
            </a>
            , licensed under AGPL-3.0.{" "}
            <a
              className="font-bold text-pd-link hover:underline"
              href={FORK_URL}
              target="_blank"
              rel="noopener"
            >
              Source code
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}
