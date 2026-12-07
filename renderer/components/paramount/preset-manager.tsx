"use client";
import React, { useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { useAtomValue } from "jotai";
import { MODELS } from "@common/models-list";
import { customModelIdsAtom } from "@/atoms/models-list-atom";
import { translationAtom } from "@/atoms/translations-atom";
import {
  modelName,
  Preset,
  PresetFormat,
  PresetSettings,
  qualityOf,
  summarise,
  usePresets,
} from "./presets";

const numberInput =
  "input h-9 w-24 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

const toInt = (value: string, max = Infinity) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
};

/** A labelled row in the editor. */
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-pd-line py-3 first:border-t-0">
      <div className="min-w-[180px]">
        <p className="text-sm font-medium text-pd-ink">{label}</p>
        {hint && <p className="text-[0.7rem] text-pd-muted">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Pill({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`pd-chip !py-1.5 ${on ? "pd-chip-on" : ""}`}
      onClick={onClick}
      aria-pressed={on}
    >
      {children}
    </button>
  );
}

/** A size in px that can be switched off (0). */
function OptionalPx({
  value,
  fallback,
  onChange,
  unit = "px",
  max,
}: {
  value: number;
  fallback: number;
  onChange: (value: number) => void;
  unit?: string;
  max?: number;
}) {
  return (
    <>
      <input
        type="checkbox"
        className="toggle"
        checked={value > 0}
        onChange={() => onChange(value > 0 ? 0 : fallback)}
      />
      <input
        type="number"
        className={numberInput}
        value={value > 0 ? value : ""}
        disabled={value <= 0}
        min={1}
        max={max}
        onChange={(e) => onChange(toInt(e.currentTarget.value, max))}
      />
      <span className="text-xs text-pd-muted">{unit}</span>
    </>
  );
}

function PresetEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: Preset;
  onSave: (preset: Preset) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Preset>(initial);
  const set = <K extends keyof PresetSettings>(key: K, value: Preset[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const lossy = draft.format !== "png";
  const t = useAtomValue(translationAtom);
  const customModels = useAtomValue(customModelIdsAtom);
  const builtInName = (id: string) => {
    const name = t(`APP.MODEL_SELECTION.MODELS.${id}.NAME` as any);
    return name && !String(name).startsWith("APP.") ? String(name) : modelName(id);
  };
  const modelIds = [
    ...Object.keys(MODELS),
    ...customModels,
    // Keep a model that's no longer installed selectable, so saving
    // doesn't silently change it.
    ...(draft.model in MODELS || customModels.includes(draft.model)
      ? []
      : [draft.model]),
  ];

  return (
    <div className="rounded-[20px] border border-pd-line2 bg-pd-surface3 px-5 py-4">
      <label className="pd-label" htmlFor={`name-${initial.id}`}>
        Name
      </label>
      <input
        id={`name-${initial.id}`}
        className="input mt-1 h-10 w-full"
        value={draft.name}
        onChange={(e) => setDraft((d) => ({ ...d, name: e.currentTarget.value }))}
        autoFocus
      />

      <div className="mt-3">
        <Field
          label="AI upscaling"
          hint="Off = convert and compress only, much faster. Width = upscale to an exact output width."
        >
          <Pill on={!draft.upscale} onClick={() => set("upscale", false)}>
            Off
          </Pill>
          {(["2", "3", "4"] as const).map((s) => (
            <Pill
              key={s}
              on={draft.upscale && draft.sizeMode === "scale" && draft.scale === s}
              onClick={() => {
                set("upscale", true);
                set("sizeMode", "scale");
                set("scale", s);
              }}
            >
              {s}x
            </Pill>
          ))}
          <Pill
            on={draft.upscale && draft.sizeMode === "width"}
            onClick={() => {
              set("upscale", true);
              set("sizeMode", "width");
            }}
          >
            Width
          </Pill>
        </Field>

        {draft.upscale && draft.sizeMode === "width" && (
          <Field
            label="Output width"
            hint="Every image is upscaled, then resized to exactly this width."
          >
            <input
              type="number"
              className={numberInput}
              value={draft.customWidth > 0 ? draft.customWidth : ""}
              min={1}
              onChange={(e) => set("customWidth", toInt(e.currentTarget.value))}
            />
            <span className="text-xs text-pd-muted">px</span>
          </Field>
        )}

        {draft.upscale && (
          <Field label="AI model" hint="Change it if results look too soft or too sharp.">
            <select
              className="select select-sm h-9 min-w-[200px]"
              value={draft.model}
              onChange={(e) => set("model", e.currentTarget.value)}
            >
              {modelIds.map((id) => (
                <option key={id} value={id}>
                  {id in MODELS ? builtInName(id) : id}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Save as">
          {(["jpg", "png", "webp"] as PresetFormat[]).map((f) => (
            <Pill key={f} on={draft.format === f} onClick={() => set("format", f)}>
              {f.toUpperCase()}
            </Pill>
          ))}
        </Field>

        <Field
          label="Quality"
          hint={
            lossy
              ? "Lower = smaller files. 80-92 is a good range."
              : "PNG is lossless, so quality doesn't apply."
          }
        >
          <input
            type="range"
            className="range range-xs w-40"
            min={40}
            max={100}
            value={qualityOf(draft.compression)}
            disabled={!lossy}
            onChange={(e) =>
              set("compression", 100 - Number(e.currentTarget.value))
            }
          />
          <span className="w-10 text-right text-sm font-medium text-pd-ink">
            {lossy ? `${qualityOf(draft.compression)}%` : "–"}
          </span>
        </Field>

        <Field
          label="Maximum size"
          hint="Shrinks images whose longest side is bigger."
        >
          <OptionalPx
            value={draft.maxLongestSide}
            fallback={2000}
            onChange={(v) => set("maxLongestSide", v)}
          />
        </Field>

        <Field label="Minimum size" hint="Enlarges images smaller than this.">
          <OptionalPx
            value={draft.minDimension}
            fallback={500}
            onChange={(v) => set("minDimension", v)}
          />
        </Field>

        <Field
          label="Product fill"
          hint="Frames the product on plain backgrounds."
        >
          <OptionalPx
            value={draft.productFillPercent}
            fallback={75}
            unit="%"
            max={100}
            onChange={(v) => set("productFillPercent", v)}
          />
        </Field>

        <Field
          label="Pad to square"
          hint="Adds a white border so the image is square."
        >
          <input
            type="checkbox"
            className="toggle"
            checked={draft.padToSquare}
            onChange={() => set("padToSquare", !draft.padToSquare)}
          />
        </Field>

        <Field
          label="Copy metadata"
          hint="Keeps EXIF and other details from the original."
        >
          <input
            type="checkbox"
            className="toggle"
            checked={draft.copyMetadata}
            onChange={() => set("copyMetadata", !draft.copyMetadata)}
          />
        </Field>

        <Field
          label="Google Merchant Center limits"
          hint="Keeps images under 64 megapixels and 16 MB."
        >
          <input
            type="checkbox"
            className="toggle"
            checked={draft.merchantLimits}
            onChange={() => set("merchantLimits", !draft.merchantLimits)}
          />
        </Field>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[0.7rem] text-pd-muted">{summarise(draft)}</p>
        <div className="flex gap-2">
          <button className="pd-btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="pd-btn-primary !px-4 !py-2 !text-[0.84rem]"
            disabled={
              draft.name.trim() === "" ||
              (draft.upscale && draft.sizeMode === "width" && draft.customWidth <= 0)
            }
            onClick={() => onSave({ ...draft, name: draft.name.trim() })}
          >
            <CheckIcon className="h-3.5 w-3.5" /> Save preset
          </button>
        </div>
      </div>
    </div>
  );
}

const iconButton =
  "flex h-8 w-8 items-center justify-center rounded-full border border-pd-line2 bg-pd-card text-pd-ink transition-colors hover:border-pd-navy disabled:opacity-30";

/** List of presets with use / edit / duplicate / delete / reorder. */
export function PresetManager() {
  const {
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
  } = usePresets();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // A new preset is edited before it's added to the list.
  const [draftNew, setDraftNew] = useState<Preset | null>(null);

  const startNew = () => {
    setEditing(null);
    setDraftNew({ ...current, id: "new", name: "" });
  };

  return (
    <div className="flex flex-col gap-2">
      {presets.map((preset, i) =>
        editing === preset.id ? (
          <PresetEditor
            key={preset.id}
            initial={preset}
            onCancel={() => setEditing(null)}
            onSave={(p) => {
              save(p);
              // Editing the preset in use keeps the current options in step.
              if (active?.id === p.id) apply(p);
              setEditing(null);
            }}
          />
        ) : (
          <div
            key={preset.id}
            className={`flex items-center gap-3 rounded-[16px] border px-4 py-3 ${
              active?.id === preset.id
                ? "border-pd-navy bg-pd-blue"
                : "border-pd-line"
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-bold text-pd-ink">
                {preset.name}
                {active?.id === preset.id && (
                  <span className="rounded-full bg-pd-navy px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em] text-pd-on-navy">
                    In use
                  </span>
                )}
              </p>
              <p className="truncate text-[0.7rem] text-pd-muted">
                {summarise(preset)}
              </p>
            </div>
            {confirmDelete === preset.id ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-pd-muted">Delete this preset?</span>
                <button
                  className="pd-btn-secondary !border-pd-red !text-pd-red"
                  onClick={() => {
                    remove(preset.id);
                    setConfirmDelete(null);
                  }}
                >
                  Delete
                </button>
                <button
                  className="pd-btn-secondary"
                  onClick={() => setConfirmDelete(null)}
                >
                  Keep
                </button>
              </div>
            ) : (
              <div className="flex shrink-0 items-center gap-1.5">
                {active?.id !== preset.id && (
                  <button
                    className="pd-btn-secondary mr-1"
                    onClick={() => apply(preset)}
                  >
                    Use
                  </button>
                )}
                <button
                  className={iconButton}
                  aria-label={`Edit ${preset.name}`}
                  data-tooltip-id="tooltip"
                  data-tooltip-content="Edit"
                  onClick={() => {
                    setDraftNew(null);
                    setEditing(preset.id);
                  }}
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  className={iconButton}
                  aria-label={`Duplicate ${preset.name}`}
                  data-tooltip-id="tooltip"
                  data-tooltip-content="Duplicate"
                  onClick={() => {
                    const copy = create(preset, `${preset.name} (copy)`);
                    setDraftNew(null);
                    setEditing(copy.id);
                  }}
                >
                  <CopyIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  className={iconButton}
                  aria-label={`Move ${preset.name} up`}
                  data-tooltip-id="tooltip"
                  data-tooltip-content="Move up"
                  disabled={i === 0}
                  onClick={() => move(preset.id, -1)}
                >
                  <ArrowUpIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  className={iconButton}
                  aria-label={`Move ${preset.name} down`}
                  data-tooltip-id="tooltip"
                  data-tooltip-content="Move down"
                  disabled={i === presets.length - 1}
                  onClick={() => move(preset.id, 1)}
                >
                  <ArrowDownIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  className={`${iconButton} hover:!border-pd-red hover:text-pd-red`}
                  aria-label={`Delete ${preset.name}`}
                  data-tooltip-id="tooltip"
                  data-tooltip-content="Delete"
                  onClick={() => setConfirmDelete(preset.id)}
                >
                  <Trash2Icon className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ),
      )}

      {presets.length === 0 && !draftNew && (
        <p className="text-xs text-pd-muted">No presets yet.</p>
      )}

      {draftNew && (
        <PresetEditor
          initial={draftNew}
          onCancel={() => setDraftNew(null)}
          onSave={(p) => {
            const { id: _id, name, ...settings } = p;
            const created = create(settings, name);
            apply(created);
            setDraftNew(null);
          }}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className="pd-btn-secondary" onClick={startNew}>
          <PlusIcon className="h-3.5 w-3.5" />
          {active ? "New preset" : "Save current options as a preset"}
        </button>
        {missingStarters > 0 && (
          <button className="pd-btn-secondary" onClick={restoreStarters}>
            <RotateCcwIcon className="h-3.5 w-3.5" /> Restore starter presets (
            {missingStarters})
          </button>
        )}
      </div>
    </div>
  );
}
