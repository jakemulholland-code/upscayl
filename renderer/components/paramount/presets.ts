"use client";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import {
  compressionAtom,
  maxLongestSideAtom,
  merchantLimitsAtom,
  minDimensionAtom,
  productFillPercentAtom,
  saveImageAsAtom,
  scaleAtom,
  upscaleEnabledAtom,
  useCustomWidthAtom,
} from "@/atoms/user-settings-atom";

export type PresetFormat = "png" | "jpg" | "webp";

/** A named bundle of output settings. Every field is editable. */
export type Preset = {
  id: string;
  name: string;
  /** Run the AI upscale; off = convert/compress only. */
  upscale: boolean;
  scale: "2" | "3" | "4";
  format: PresetFormat;
  /** Upscayl's compression (0-100). JPG/WebP quality = 100 - compression. */
  compression: number;
  /** Largest width/height in px (0 = off). */
  maxLongestSide: number;
  /** Smallest width/height in px (0 = off). */
  minDimension: number;
  /** Product fill % on plain backgrounds (0 = off). */
  productFillPercent: number;
  /** Keep within Google Merchant Center's 64 MP / 16 MB limits. */
  merchantLimits: boolean;
};

export type PresetSettings = Omit<Preset, "id" | "name">;

/** Presets the app starts with. They can be edited or deleted like any other. */
export const STARTER_PRESETS: Preset[] = [
  {
    id: "starter-gmc",
    name: "Google Merchant Center",
    upscale: true,
    scale: "4",
    format: "jpg",
    compression: 8,
    maxLongestSide: 0,
    minDimension: 500,
    productFillPercent: 75,
    merchantLimits: true,
  },
  {
    id: "starter-web",
    name: "Compress for web",
    upscale: false,
    scale: "2",
    format: "webp",
    compression: 20,
    maxLongestSide: 2000,
    minDimension: 0,
    productFillPercent: 0,
    merchantLimits: false,
  },
  {
    id: "starter-jpg",
    name: "Convert to JPG",
    upscale: false,
    scale: "2",
    format: "jpg",
    compression: 8,
    maxLongestSide: 0,
    minDimension: 0,
    productFillPercent: 0,
    merchantLimits: false,
  },
  {
    id: "starter-png",
    name: "Convert to PNG",
    upscale: false,
    scale: "2",
    format: "png",
    compression: 0,
    maxLongestSide: 0,
    minDimension: 0,
    productFillPercent: 0,
    merchantLimits: false,
  },
  {
    id: "starter-webp",
    name: "Convert to WebP",
    upscale: false,
    scale: "2",
    format: "webp",
    compression: 8,
    maxLongestSide: 0,
    minDimension: 0,
    productFillPercent: 0,
    merchantLimits: false,
  },
  {
    id: "starter-print",
    name: "Upscale for print",
    upscale: true,
    scale: "4",
    format: "png",
    compression: 0,
    maxLongestSide: 0,
    minDimension: 0,
    productFillPercent: 0,
    merchantLimits: false,
  },
];

export const presetsAtom = atomWithStorage<Preset[]>(
  "pdPresets",
  STARTER_PRESETS,
);

export const qualityOf = (compression: number) =>
  Math.min(100, Math.max(1, 100 - compression));

/** One-line description, e.g. "Upscale 4x · JPG 92% · min 500px". */
export const summarise = (p: PresetSettings) => {
  const parts = [
    p.upscale ? `Upscale ${p.scale}x` : "No upscaling",
    p.format === "png"
      ? "PNG"
      : `${p.format.toUpperCase()} ${qualityOf(p.compression)}%`,
  ];
  if (p.maxLongestSide > 0) parts.push(`max ${p.maxLongestSide}px`);
  if (p.minDimension > 0) parts.push(`min ${p.minDimension}px`);
  if (p.productFillPercent > 0) parts.push(`fill ${p.productFillPercent}%`);
  if (p.merchantLimits) parts.push("GMC limits");
  return parts.join(" · ");
};

const sameSettings = (a: PresetSettings, b: PresetSettings) =>
  a.upscale === b.upscale &&
  (!a.upscale || a.scale === b.scale) &&
  a.format === b.format &&
  // PNG ignores quality, so don't let it make a preset look "modified".
  (a.format === "png" || a.compression === b.compression) &&
  a.maxLongestSide === b.maxLongestSide &&
  a.minDimension === b.minDimension &&
  a.productFillPercent === b.productFillPercent &&
  a.merchantLimits === b.merchantLimits;

const newId = () =>
  `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Presets plus the current settings. The active preset is whichever one
 * matches the current settings, so changing any option by hand shows as
 * "Custom" until it's saved to a preset.
 */
export function usePresets() {
  const [presets, setPresets] = useAtom(presetsAtom);
  const [upscale, setUpscale] = useAtom(upscaleEnabledAtom);
  const [scale, setScale] = useAtom(scaleAtom);
  const [format, setFormat] = useAtom(saveImageAsAtom);
  const [compression, setCompression] = useAtom(compressionAtom);
  const [maxLongestSide, setMaxLongestSide] = useAtom(maxLongestSideAtom);
  const [minDimension, setMinDimension] = useAtom(minDimensionAtom);
  const [productFillPercent, setProductFill] = useAtom(productFillPercentAtom);
  const [merchantLimits, setMerchantLimits] = useAtom(merchantLimitsAtom);
  const [useCustomWidth, setUseCustomWidth] = useAtom(useCustomWidthAtom);

  const current: PresetSettings = {
    upscale,
    scale: (["2", "3", "4"].includes(scale) ? scale : "4") as Preset["scale"],
    format: (format === "jpeg" || format === "jfif"
      ? "jpg"
      : format) as PresetFormat,
    compression: Number(compression) || 0,
    maxLongestSide,
    minDimension,
    productFillPercent,
    merchantLimits,
  };

  // A custom width (Settings) overrides the scale, so no preset matches.
  const active =
    upscale && useCustomWidth
      ? null
      : (presets.find((p) => sameSettings(p, current)) ?? null);

  const apply = (p: PresetSettings) => {
    setUpscale(p.upscale);
    setScale(p.scale);
    setFormat(p.format);
    setCompression(p.compression);
    setMaxLongestSide(p.maxLongestSide);
    setMinDimension(p.minDimension);
    setProductFill(p.productFillPercent);
    setMerchantLimits(p.merchantLimits);
    // A custom width would override the preset's scale.
    setUseCustomWidth(false);
  };

  const save = (preset: Preset) =>
    setPresets((list) =>
      list.some((p) => p.id === preset.id)
        ? list.map((p) => (p.id === preset.id ? preset : p))
        : [...list, preset],
    );

  const create = (settings: PresetSettings, name: string): Preset => {
    const preset = { ...settings, id: newId(), name };
    setPresets((list) => [...list, preset]);
    return preset;
  };

  const remove = (id: string) =>
    setPresets((list) => list.filter((p) => p.id !== id));

  const move = (id: string, by: -1 | 1) =>
    setPresets((list) => {
      const i = list.findIndex((p) => p.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  /** Adds back any starter presets that were deleted. */
  const restoreStarters = () =>
    setPresets((list) => [
      ...list,
      ...STARTER_PRESETS.filter((s) => !list.some((p) => p.id === s.id)),
    ]);

  const missingStarters = STARTER_PRESETS.filter(
    (s) => !presets.some((p) => p.id === s.id),
  ).length;

  return {
    presets,
    current,
    active,
    apply,
    save,
    create,
    remove,
    move,
    restoreStarters,
    missingStarters,
  };
}
