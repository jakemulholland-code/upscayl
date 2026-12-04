"use client";
import React, { useMemo, useState } from "react";
import { AlertTriangleIcon, FolderOpenIcon, PlusIcon } from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { ResultItem } from "@common/types/types";
import { JobOutcome } from "./use-upscale-job";
import { fileUrl, formatBytes, formatSize } from "./format";
import { ResultViewer } from "./result-viewer";

type Filter = "all" | "attention";
type Sort = "name" | "largest";

export function ResultsGallery({
  outcome,
  onDone,
}: {
  outcome: JobOutcome;
  onDone: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [showMessages, setShowMessages] = useState(false);

  const { items, outputFolders, messages, stopped, kind } = outcome;
  const converted = kind === "convert";
  const ready = items.filter((i) => i.status === "ok").length;
  const attention = items.filter((i) => i.status !== "ok").length;
  const totalBytes = items.reduce((sum, i) => sum + (i.bytes ?? 0), 0);

  const visible = useMemo(() => {
    const list = items.filter(
      (item) => filter === "all" || item.status !== "ok",
    );
    return [...list].sort((a, b) =>
      sort === "largest"
        ? (b.bytes ?? -1) - (a.bytes ?? -1)
        : a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  }, [items, filter, sort]);

  const openFolder = () => {
    outputFolders.forEach((folder) =>
      window.electron.send(ELECTRON_COMMANDS.OPEN_FOLDER, folder),
    );
  };

  const toggle = (on: boolean) => (on ? "pd-chip pd-chip-on" : "pd-chip");

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-pd-surface3">
      {/* HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-pd-line bg-pd-card px-8 py-6">
        <div>
          <p className="pd-kicker">{stopped ? "Stopped" : "Results"}</p>
          <h1 className="pd-display mt-2 text-[2.4rem]">
            {items.length - items.filter((i) => i.status === "failed").length}{" "}
            Image
            {items.length === 1 ? "" : "s"}{" "}
            <span className="text-pd-teal-dark">
              {converted ? "Converted" : "Upscaled"}
            </span>
          </h1>
        </div>
        <div className="flex gap-2">
          {outputFolders.length > 0 && (
            <button className="pd-btn-secondary" onClick={openFolder}>
              <FolderOpenIcon className="h-3.5 w-3.5" /> Open folder
            </button>
          )}
          <button className="pd-btn-primary" onClick={onDone}>
            <PlusIcon className="h-3.5 w-3.5" /> {converted ? "Convert more" : "Upscale more"}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        {/* SUMMARY + FILTERS */}
        <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
          <Stat value={ready} label="Ready" />
          <Stat
            value={attention}
            label="Need a look"
            tone={attention > 0 ? "amber" : undefined}
          />
          <Stat value={formatBytes(totalBytes)} label="Total size" />
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              className={toggle(filter === "all")}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              className={toggle(filter === "attention")}
              onClick={() => setFilter("attention")}
              disabled={attention === 0}
            >
              Need a look
            </button>
            <span className="mx-1 w-px bg-pd-line" aria-hidden="true" />
            <button
              className={toggle(sort === "name")}
              onClick={() => setSort("name")}
            >
              Name
            </button>
            <button
              className={toggle(sort === "largest")}
              onClick={() => setSort("largest")}
            >
              Largest first
            </button>
          </div>
        </div>

        {messages.length > 0 && (
          <div className="mb-5 rounded-[20px] border border-[rgba(232,168,40,0.4)] bg-[rgba(232,168,40,0.07)] px-4 py-3 text-xs">
            <button
              className="flex w-full items-center gap-2 text-left font-medium text-pd-warn"
              onClick={() => setShowMessages((v) => !v)}
            >
              <AlertTriangleIcon className="h-3.5 w-3.5" />
              {messages.length} note{messages.length === 1 ? "" : "s"} from
              this run
              <span className="ml-auto font-normal underline">
                {showMessages ? "Hide" : "Show"}
              </span>
            </button>
            {showMessages && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-pd-text">
                {messages.map((m, i) => (
                  <li key={i} className="whitespace-pre-line break-words">
                    {m}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* GRID */}
        {visible.length === 0 ? (
          <p className="py-16 text-center text-sm text-pd-muted">
            Nothing to show here.
          </p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
            {visible.map((item, index) => (
              <ResultCard
                key={item.original}
                item={item}
                onOpen={() => setOpenIndex(index)}
              />
            ))}
          </div>
        )}
        <p className="mt-6 text-center text-[0.66rem] text-pd-muted2">
          Click an image for a large before and after view.
        </p>
      </div>

      {openIndex !== null && visible[openIndex] && (
        <ResultViewer
          items={visible}
          index={openIndex}
          setIndex={setOpenIndex}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </div>
  );
}

function Stat({
  value,
  label,
  tone,
}: {
  value: React.ReactNode;
  label: string;
  tone?: "amber";
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span
        className={`pd-display text-3xl ${
          tone === "amber" ? "!text-pd-warn" : ""
        }`}
      >
        {value}
      </span>
      <span className="pd-label">{label}</span>
    </div>
  );
}

function ResultCard({
  item,
  onOpen,
}: {
  item: ResultItem;
  onOpen: () => void;
}) {
  const border =
    item.status === "failed"
      ? "border-pd-red"
      : item.status === "warning"
        ? "border-pd-amber"
        : "border-pd-line hover:border-pd-navy";
  return (
    <button
      onClick={onOpen}
      className={`group flex flex-col overflow-hidden rounded-[20px] border bg-pd-card text-left transition-colors ${border}`}
      
    >
      <div className="checker flex aspect-square w-full items-center justify-center overflow-hidden bg-pd-surface2">
        {item.output ? (
          <img
            src={fileUrl(item.output)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="px-4 text-center text-xs text-pd-red">
            Not upscaled
          </span>
        )}
      </div>
      <div className="border-t border-pd-line px-3 py-2.5 text-[0.7rem] leading-relaxed">
        <p className="truncate text-[0.8rem] font-bold text-pd-ink" title={item.name}>
          {item.name}
        </p>
        {item.output && (
          <p className="text-pd-text">
            {formatSize(item.width, item.height)} · {formatBytes(item.bytes)}
          </p>
        )}
        <p className="text-pd-muted2">
          was {formatSize(item.originalWidth, item.originalHeight)} ·{" "}
          {formatBytes(item.originalBytes)}
        </p>
        {item.status !== "ok" && (
          <p
            className={`mt-1 line-clamp-2 font-medium ${
              item.status === "failed" ? "text-pd-red" : "text-pd-warn"
            }`}
            title={item.notes.join("\n")}
          >
            {item.notes[0]}
          </p>
        )}
        {item.status === "ok" && item.notes.length > 0 && (
          <p
            className="mt-1 font-medium text-pd-teal-dark"
            title={item.notes.join("\n")}
          >
            Fitted to Merchant Center limits
          </p>
        )}
      </div>
    </button>
  );
}
