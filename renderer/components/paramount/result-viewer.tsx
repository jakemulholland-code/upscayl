"use client";
import React, { useEffect } from "react";
import { ReactCompareSlider } from "react-compare-slider";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderSearchIcon,
  XIcon,
} from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { ResultItem } from "@common/types/types";
import { fileUrl, formatBytes, formatSize } from "./format";

export function ResultViewer({
  items,
  index,
  setIndex,
  onClose,
}: {
  items: ResultItem[];
  index: number;
  setIndex: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[index];
  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && hasPrev) setIndex(index - 1);
      if (e.key === "ArrowRight" && hasNext) setIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, hasPrev, hasNext]);

  const growth =
    item.bytes && item.originalBytes
      ? `${(item.bytes / item.originalBytes).toFixed(1)}× the original`
      : null;

  return (
    <div
      className="fixed inset-0 z-40 flex bg-[rgba(22,24,29,0.55)] p-6"
      onClick={onClose}
    >
      <div
        className="mx-auto flex w-full max-w-[1400px] overflow-hidden rounded-[30px] bg-pd-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* COMPARE */}
        <div className="checker relative flex-1 bg-pd-surface2">
          {item.output ? (
            <ReactCompareSlider
              className="h-full w-full"
              itemOne={
                <img
                  src={fileUrl(item.original)}
                  alt="Original"
                  className="h-full w-full object-contain"
                  draggable={false}
                />
              }
              itemTwo={
                <img
                  src={fileUrl(item.output)}
                  alt="Upscaled"
                  className="h-full w-full object-contain"
                  draggable={false}
                />
              }
            />
          ) : (
            <img
              src={fileUrl(item.original)}
              alt="Original"
              className="h-full w-full object-contain"
              draggable={false}
            />
          )}
          <span className="pd-label absolute left-4 top-4 rounded-full bg-pd-card/90 px-2.5 py-1">
            Original
          </span>
          {item.output && (
            <span className="pd-label absolute right-4 top-4 rounded-full bg-pd-card/90 px-2.5 py-1">
              Upscaled
            </span>
          )}
          {hasPrev && (
            <button
              aria-label="Previous image"
              className="absolute left-4 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-pd-line bg-pd-card text-pd-ink hover:border-pd-navy"
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
          )}
          {hasNext && (
            <button
              aria-label="Next image"
              className="absolute right-4 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-pd-line bg-pd-card text-pd-ink hover:border-pd-navy"
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* DETAILS */}
        <aside className="flex w-[300px] shrink-0 flex-col border-l border-pd-line">
          <div className="flex items-start justify-between gap-3 border-b border-pd-line px-5 py-4">
            <div className="min-w-0">
              <p className="pd-kicker">
                {index + 1} of {items.length}
              </p>
              <p
                className="pd-display mt-1 break-words text-xl"
                title={item.name}
              >
                {item.name}
              </p>
            </div>
            <button
              aria-label="Close"
              className="rounded-full p-1 text-pd-muted hover:text-pd-ink"
              onClick={onClose}
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-xs">
            <Detail
              label="Upscaled"
              value={
                item.output
                  ? `${formatSize(item.width, item.height)} px`
                  : "Not upscaled"
              }
              sub={item.output ? formatBytes(item.bytes) : undefined}
            />
            <Detail
              label="Original"
              value={`${formatSize(item.originalWidth, item.originalHeight)} px`}
              sub={formatBytes(item.originalBytes)}
            />
            {growth && <Detail label="File size" value={growth} />}

            {item.notes.length > 0 && (
              <div
                className={`rounded-[16px] px-3 py-2.5 leading-relaxed ${
                  item.status === "failed"
                    ? "bg-[rgba(218,26,80,0.06)] text-pd-red"
                    : item.status === "warning"
                      ? "bg-[rgba(232,168,40,0.08)] text-pd-warn"
                      : "bg-pd-blue text-pd-navy"
                }`}
              >
                {item.notes.map((note, i) => (
                  <p key={i}>{note}</p>
                ))}
              </div>
            )}

            <div>
              <p className="pd-label mb-1">Saved to</p>
              <p className="break-all text-pd-muted">
                {item.output ?? "–"}
              </p>
            </div>
          </div>

          {item.output && (
            <div className="border-t border-pd-line px-5 py-4">
              <button
                className="pd-btn-secondary w-full"
                onClick={() =>
                  window.electron.send(
                    ELECTRON_COMMANDS.SHOW_IN_FOLDER,
                    item.output,
                  )
                }
              >
                <FolderSearchIcon className="h-3.5 w-3.5" /> Show in folder
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Detail({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div>
      <p className="pd-label mb-1">{label}</p>
      <p className="pd-display text-2xl">{value}</p>
      {sub && <p className="text-pd-muted">{sub}</p>}
    </div>
  );
}
