"use client";
import React, { useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  EraserIcon,
  FileSpreadsheetIcon,
  SearchIcon,
  FolderIcon,
  ImageUpIcon,
  LayersIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { CsvMatchResult, ResolvedInputs } from "@common/types/types";
import {
  merchantLimitsAtom,
  minDimensionAtom,
  productFillPercentAtom,
  rememberOutputFolderAtom,
  saveImageAsAtom,
  savedOutputPathAtom,
  scaleAtom,
  upscaleEnabledAtom,
  useCustomWidthAtom,
  customWidthAtom,
} from "@/atoms/user-settings-atom";
import { summarise, usePresets } from "./presets";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useToast } from "@/components/ui/use-toast";
import { JobProgress } from "./use-upscale-job";

export const EMPTY_INPUTS: ResolvedInputs = { images: [], folders: [] };

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export const countImages = (inputs: ResolvedInputs) =>
  inputs.images.length +
  inputs.folders.reduce((sum, folder) => sum + folder.count, 0);

function OptionChip({
  label,
  on,
  wide,
  children,
}: {
  label: React.ReactNode;
  on?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={`pd-chip ${on ? "pd-chip-on" : ""}`}>
          {label}
          <ChevronDownIcon className="h-3 w-3 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={`${wide ? "w-80" : "w-64"} rounded-[20px] border-pd-line bg-pd-card p-3 text-xs text-pd-text shadow-[0_8px_24px_rgba(16,24,40,0.08)]`}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

function ChoiceRow({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left hover:bg-pd-surface3 ${
        selected ? "bg-pd-blue font-bold text-pd-navy" : ""
      }`}
    >
      <span>{children}</span>
      {selected && <CheckIcon className="h-3.5 w-3.5" />}
    </button>
  );
}

export function StartScreen({
  inputs,
  setInputs,
  onRun,
  onStop,
  running,
  progress,
  onOpenSettings,
  markedCount,
  onRemoveLogos,
  csv,
  onCsv,
  onRemoveCsv,
  replacedCount,
  onFindImages,
}: {
  /** The attached product CSV, matched to the images. */
  csv: CsvMatchResult | null;
  onCsv: (path: string, images?: string[]) => Promise<CsvMatchResult>;
  onRemoveCsv: () => void;
  /** How many images have a higher-res version swapped in. */
  replacedCount: number;
  onFindImages: () => void;
  onOpenSettings: () => void;
  /** How many images have areas marked for removal. */
  markedCount: number;
  onRemoveLogos: () => void;
  inputs: ResolvedInputs;
  setInputs: (inputs: ResolvedInputs) => void;
  onRun: () => void;
  onStop: () => void;
  running: boolean;
  progress: JobProgress;
}) {
  const { toast } = useToast();
  const [dragging, setDragging] = useState(false);

  const [minDimension, setMinDimension] = useAtom(minDimensionAtom);
  const [productFill, setProductFill] = useAtom(productFillPercentAtom);
  const merchantLimits = useAtomValue(merchantLimitsAtom);
  const [scale, setScale] = useAtom(scaleAtom);
  const [upscale, setUpscale] = useAtom(upscaleEnabledAtom);
  const customWidth = useAtomValue(customWidthAtom);
  const { presets, active, apply } = usePresets();
  const verb = upscale ? "Upscale" : "Convert";
  const [useCustomWidth, setUseCustomWidth] = useAtom(useCustomWidthAtom);
  const [format, setFormat] = useAtom(saveImageAsAtom);
  const [useChosenFolder, setUseChosenFolder] = useAtom(
    rememberOutputFolderAtom,
  );
  const [chosenFolder, setChosenFolder] = useAtom(savedOutputPathAtom);

  const total = countImages(inputs);
  const productReady = minDimension > 0 || productFill > 0;

  const attach = async (csvPath: string, images?: string[]) => {
    const match = await onCsv(csvPath, images);
    const matched = Object.keys(match.matches).length;
    if (match.error || matched === 0) {
      toast({
        title: match.error ? "Couldn't read the CSV" : "No images matched the CSV",
        description:
          match.error ??
          "Images are matched by file name: the SKU, or the name of the image URL's file.",
      });
    }
  };

  const resolve = async (paths: string[]) => {
    if (paths.length === 0) return;
    // A product CSV can be dropped with the images, or on its own later.
    const csvPath = paths.find((p) => p.toLowerCase().endsWith(".csv"));
    const others = paths.filter((p) => !p.toLowerCase().endsWith(".csv"));
    if (others.length === 0 && csvPath) {
      if (total === 0) {
        toast({
          title: "Add the images too",
          description: "Drop the images (or their folder) with the CSV.",
        });
        return;
      }
      await attach(csvPath);
      return;
    }
    const resolved: ResolvedInputs = await window.electron.invoke(
      ELECTRON_COMMANDS.RESOLVE_INPUTS,
      others,
    );
    if (countImages(resolved) === 0) {
      toast({
        title: "No images found",
        description: "Drop PNG, JPG or WebP images, or a folder of them.",
      });
      return;
    }
    setInputs(resolved);
    if (csvPath) {
      await attach(csvPath, [
        ...resolved.images,
        ...resolved.folders.flatMap((folder) => folder.images),
      ]);
    }
  };

  const chooseCsv = async () => {
    const csvPath: string | null = await window.electron.invoke(
      ELECTRON_COMMANDS.SELECT_CSV,
    );
    if (csvPath) await attach(csvPath);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (running) return;
    const paths = Array.from(e.dataTransfer.files)
      .map((file) => window.electron.getPathForFile(file))
      .filter(Boolean);
    resolve(paths);
  };

  const browseFiles = async () => {
    const files: string[] = await window.electron.invoke(
      ELECTRON_COMMANDS.SELECT_FILES,
    );
    resolve(files ?? []);
  };

  const chooseFolder = async () => {
    const folder: string | null = await window.electron.invoke(
      ELECTRON_COMMANDS.SELECT_FOLDER,
    );
    if (folder) resolve([folder]);
  };

  const chooseOutputFolder = async () => {
    const folder: string | null = await window.electron.invoke(
      ELECTRON_COMMANDS.SELECT_FOLDER,
    );
    if (folder) {
      setChosenFolder(folder);
      setUseChosenFolder(true);
    }
  };

  const selectionSummary = () => {
    if (inputs.folders.length === 1 && inputs.images.length === 0) {
      const folder = inputs.folders[0];
      return {
        title: `${folder.count} image${folder.count === 1 ? "" : "s"}`,
        detail: `in ${baseName(folder.path)}`,
      };
    }
    if (inputs.folders.length === 0 && inputs.images.length === 1) {
      return { title: baseName(inputs.images[0]), detail: "1 image" };
    }
    const names = [
      ...inputs.folders.map((f) => `${baseName(f.path)} (${f.count})`),
      ...inputs.images.map(baseName),
    ];
    const shown = names.slice(0, 3).join(", ");
    return {
      title: `${total} images`,
      detail: names.length > 3 ? `${shown} and ${names.length - 3} more` : shown,
    };
  };

  const percent = parseFloat(progress.percent) || 0;
  const overall =
    progress.total > 0
      ? Math.min(100, ((progress.done + percent / 100) / progress.total) * 100)
      : percent;

  return (
    <div className="flex flex-1 flex-col items-center overflow-y-auto bg-pd-surface3 px-6 py-12">
      <div className="pd-kicker flex items-center gap-2">
        Product image upscaler
      </div>
      <h1 className="pd-display mt-4 text-center text-[3.4rem]">
        {verb} Your{" "}
        <span className="text-pd-red">Images</span>
      </h1>
      <p className="mt-3 max-w-[520px] text-center text-sm font-normal leading-relaxed text-pd-muted">
        {upscale
          ? "Add single images or a whole folder. They're upscaled with AI and, with Product ready on, sized and framed for product listings."
          : "Add single images or a whole folder. They're re-saved in the chosen format and quality, without AI upscaling."}
      </p>

      {/* DROP ZONE */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={onDrop}
        className={`mt-8 w-full max-w-[560px] rounded-[30px] border-[1.5px] border-dashed bg-pd-card px-6 py-10 text-center transition-colors ${
          dragging
            ? "border-pd-navy bg-pd-blue"
            : "border-pd-line2"
        }`}
      >
        {total === 0 ? (
          <>
            <ImageUpIcon
              className="mx-auto h-8 w-8 text-pd-navy"
              strokeWidth={1.5}
            />
            <p className="pd-display mt-3 text-xl">
              Drop images or a folder here
            </p>
            <p className="mt-1 text-xs text-pd-muted">
              or{" "}
              <button
                className="font-bold text-pd-link underline-offset-2 hover:underline"
                onClick={browseFiles}
              >
                browse files
              </button>{" "}
              ·{" "}
              <button
                className="font-bold text-pd-link underline-offset-2 hover:underline"
                onClick={chooseFolder}
              >
                choose folder
              </button>
            </p>
            <p className="mt-3 text-[0.66rem] text-pd-muted2">
              PNG, JPG and WebP · drop the product CSV with them to look
              for higher-res images
            </p>
          </>
        ) : (
          <div className="flex items-center gap-4 text-left">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-pd-blue">
              {inputs.folders.length > 0 ? (
                <FolderIcon className="h-5 w-5 text-pd-navy" />
              ) : (
                <ImageUpIcon className="h-5 w-5 text-pd-navy" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="pd-display truncate text-xl">
                {selectionSummary().title}
              </p>
              <p className="truncate text-xs text-pd-muted">
                {selectionSummary().detail}
              </p>
            </div>
            {!running && (
              <button
                className={`pd-btn-secondary ${markedCount > 0 ? "border-pd-navy" : ""}`}
                onClick={onRemoveLogos}
                title="Paint over logos to remove them before upscaling"
              >
                <EraserIcon className="h-3.5 w-3.5" />
                {markedCount > 0
                  ? `Logos marked (${markedCount})`
                  : "Remove logos"}
              </button>
            )}
            {!running && (
              <button
                className="pd-btn-secondary"
                onClick={() => setInputs(EMPTY_INPUTS)}
              >
                <XIcon className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* PRODUCT CSV */}
      {total > 0 && (
        <div className="mt-3 flex w-full max-w-[560px] items-center gap-3 rounded-[20px] border border-pd-line bg-pd-card px-4 py-2.5 text-xs">
          <FileSpreadsheetIcon className="h-4 w-4 shrink-0 text-pd-navy" />
          {csv ? (
            <>
              <span className="min-w-0 flex-1 truncate text-pd-muted">
                <span className="font-bold text-pd-ink">{csv.csvName}</span>
                {" · "}
                {Object.keys(csv.matches).length} of {total} images matched
                {replacedCount > 0 && ` · ${replacedCount} higher-res`}
              </span>
              {!running && (
                <>
                  <button
                    className="pd-btn-secondary py-1.5"
                    onClick={onFindImages}
                    disabled={Object.keys(csv.matches).length === 0}
                  >
                    <SearchIcon className="h-3.5 w-3.5" /> Find higher-res
                  </button>
                  <button
                    className="text-pd-muted hover:text-pd-ink"
                    onClick={onRemoveCsv}
                    aria-label="Remove CSV"
                  >
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 text-pd-muted">
                Attach the product CSV to look for higher-res images first.
              </span>
              {!running && (
                <button className="pd-btn-secondary py-1.5" onClick={chooseCsv}>
                  Attach CSV
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* OPTIONS */}
      <div className="mt-4 flex max-w-[620px] flex-wrap justify-center gap-2">
        <OptionChip
          wide
          on={!!active}
          label={
            <>
              <LayersIcon className="h-3.5 w-3.5" />
              {active ? active.name : "Custom settings"}
            </>
          }
        >
          <p className="pd-label mb-2">Preset</p>
          <div className="max-h-[320px] overflow-y-auto">
            {presets.map((preset) => (
              <ChoiceRow
                key={preset.id}
                selected={active?.id === preset.id}
                onClick={() => apply(preset)}
              >
                <span className="block">{preset.name}</span>
                <span className="block text-[0.66rem] font-normal text-pd-muted">
                  {summarise(preset)}
                </span>
              </ChoiceRow>
            ))}
          </div>
          {!active && (
            <p className="mt-2 text-[0.66rem] text-pd-muted2">
              Your current options don&apos;t match a preset. Save them as one
              in Settings.
            </p>
          )}
          <button
            className="pd-btn-secondary mt-2 w-full"
            onClick={onOpenSettings}
          >
            <SlidersHorizontalIcon className="h-3.5 w-3.5" /> Edit presets
          </button>
        </OptionChip>

        <OptionChip
          on={productReady}
          label={
            <>
              {productReady && <CheckIcon className="h-3.5 w-3.5" />}
              Product ready
              {productReady && (
                <span className="opacity-80">
                  {minDimension > 0 && ` · ${minDimension}px`}
                  {productFill > 0 && ` · ${productFill}%`}
                </span>
              )}
            </>
          }
        >
          <p className="pd-label mb-2">Product ready</p>
          <p className="mb-3 leading-relaxed text-pd-muted">
            Makes every image at least the minimum size, and on plain
            backgrounds frames the product to fill the image.
          </p>
          <ChoiceRow
            selected={productReady}
            onClick={() => {
              setMinDimension(minDimension > 0 ? minDimension : 500);
              setProductFill(productFill > 0 ? productFill : 75);
            }}
          >
            On · {minDimension > 0 ? minDimension : 500}px ·{" "}
            {productFill > 0 ? productFill : 75}%
          </ChoiceRow>
          <ChoiceRow
            selected={!productReady}
            onClick={() => {
              setMinDimension(0);
              setProductFill(0);
            }}
          >
            Off
          </ChoiceRow>
          <p className="mt-2 text-[0.66rem] text-pd-muted2">
            Change the size and fill in Settings.
            {merchantLimits &&
              " Outputs are always kept under Google Merchant Center's 64 MP / 16 MB limits."}
          </p>
        </OptionChip>

        <OptionChip
          label={
            !upscale
              ? "No upscaling"
              : useCustomWidth
                ? `${customWidth}px wide`
                : `${scale}x`
          }
        >
          <p className="pd-label mb-2">Upscale</p>
          {["2", "3", "4"].map((value) => (
            <ChoiceRow
              key={value}
              selected={upscale && !useCustomWidth && scale === value}
              onClick={() => {
                setUpscale(true);
                setUseCustomWidth(false);
                setScale(value);
              }}
            >
              {value}x larger
            </ChoiceRow>
          ))}
          <ChoiceRow selected={!upscale} onClick={() => setUpscale(false)}>
            No upscaling (convert / compress only)
          </ChoiceRow>
          {customWidth > 0 && (
            <ChoiceRow
              selected={upscale && useCustomWidth}
              onClick={() => {
                setUpscale(true);
                setUseCustomWidth(true);
              }}
            >
              {customWidth}px wide
            </ChoiceRow>
          )}
          <p className="mt-2 text-[0.66rem] text-pd-muted2">
            Set an exact output width in Settings or in a preset.
          </p>
        </OptionChip>

        <OptionChip label={format.toUpperCase()}>
          <p className="pd-label mb-2">Save as</p>
          {(["png", "jpg", "webp"] as const).map((value) => (
            <ChoiceRow
              key={value}
              selected={format === value}
              onClick={() => setFormat(value)}
            >
              {value.toUpperCase()}
            </ChoiceRow>
          ))}
        </OptionChip>

        <OptionChip
          label={
            <>
              <FolderIcon className="h-3.5 w-3.5" />
              {useChosenFolder && chosenFolder
                ? baseName(chosenFolder)
                : "Next to originals"}
            </>
          }
        >
          <p className="pd-label mb-2">Save to</p>
          <ChoiceRow
            selected={!(useChosenFolder && chosenFolder)}
            onClick={() => setUseChosenFolder(false)}
          >
            Next to the originals
          </ChoiceRow>
          {chosenFolder && (
            <ChoiceRow
              selected={useChosenFolder}
              onClick={() => setUseChosenFolder(true)}
            >
              <span className="block max-w-[180px] truncate">
                {chosenFolder}
              </span>
            </ChoiceRow>
          )}
          <button
            className="pd-btn-secondary mt-2 w-full"
            onClick={chooseOutputFolder}
          >
            Choose a folder
          </button>
        </OptionChip>
      </div>

      {/* RUN / PROGRESS */}
      <div className="mt-8 flex w-full max-w-[560px] flex-col items-center">
        {!running ? (
          <button
            className="pd-btn-primary min-w-[240px]"
            disabled={total === 0}
            onClick={onRun}
          >
            {total === 0
              ? "Add images to start"
              : `${verb} ${total} image${total === 1 ? "" : "s"}`}
            {total > 0 && <ArrowRightIcon className="h-4 w-4" />}
          </button>
        ) : (
          <div className="pd-panel w-full p-5">
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <p className="pd-kicker">{upscale ? "Upscaling" : "Converting"}</p>
                <p className="mt-1 truncate text-xs text-pd-muted">
                  {progress.current}
                </p>
              </div>
              <p className="pd-display shrink-0 text-3xl">
                {progress.total > 0 ? (
                  <>
                    {progress.done}
                    <span className="text-base font-semibold text-pd-muted2">
                      {" "}
                      / {progress.total}
                    </span>
                  </>
                ) : (
                  `${Math.round(percent)}%`
                )}
              </p>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-pd-line">
              <div
                className="h-full rounded-full bg-pd-teal transition-[width] duration-500"
                style={{ width: `${overall}%` }}
              />
            </div>
            <div className="mt-4 flex justify-end">
              <button className="pd-btn-secondary" onClick={onStop}>
                Stop
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
