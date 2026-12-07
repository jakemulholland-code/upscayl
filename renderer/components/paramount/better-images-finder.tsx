"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  ExternalLinkIcon,
  ImageUpIcon,
  Loader2Icon,
  RotateCcwIcon,
  SearchIcon,
  SparklesIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { sanitizePath } from "@common/sanitize-path";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  FindCandidatesResult,
  ImageCandidate,
  ProductRow,
} from "@common/types/types";

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const fileUrl = (p: string) => "file:///" + sanitizePath(p);

export type SearchState = FindCandidatesResult | "searching";

// Progress messages arrive on a channel that can't be unsubscribed, so one
// listener is registered for the window and forwards to the open finder.
let statusSink: ((message: string) => void) | null = null;
const listenForStatus = () => {
  const w = window as any;
  if (w.__pdBetterImagesListener) return;
  w.__pdBetterImagesListener = true;
  window.electron.on(
    ELECTRON_COMMANDS.BETTER_IMAGES_STATUS,
    (_: unknown, message: string) => statusSink?.(message),
  );
};

function AiBadge({ ai }: { ai: ImageCandidate["ai"] }) {
  if (!ai) return null;
  const pct = Math.round(ai.confidence * 100);
  return (
    <span
      title={ai.note}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.66rem] font-bold ${
        ai.same ? "bg-pd-teal/20 text-pd-teal" : "bg-pd-red/15 text-pd-red"
      }`}
    >
      <SparklesIcon className="h-3 w-3" />
      {ai.same ? `Same product ${pct}%` : `Different ${pct}%`}
    </span>
  );
}

/**
 * Full-screen review of larger versions of each product image, found by a
 * Google Lens reverse search and a title search. The user picks one to use
 * instead of the original, or keeps the original.
 */
export function BetterImagesFinder({
  images,
  products,
  results,
  setResults,
  replacements,
  setReplacements,
  onClose,
}: {
  images: string[];
  products: Record<string, ProductRow>;
  results: Record<string, SearchState>;
  setResults: React.Dispatch<React.SetStateAction<Record<string, SearchState>>>;
  replacements: Record<string, string>;
  setReplacements: (next: Record<string, string>) => void;
  onClose: () => void;
}) {
  const matched = images.filter((image) => products[image]);
  const [selected, setSelected] = useState(matched[0] ?? "");
  const [status, setStatus] = useState("");
  const [aiModel, setAiModel] = useState<string | null | undefined>(undefined);
  const [canStartAi, setCanStartAi] = useState(false);
  const [startingAi, setStartingAi] = useState(false);
  const [sizes, setSizes] = useState<Record<string, [number, number]>>({});
  const [onlySmall, setOnlySmall] = useState(true);
  const [busy, setBusy] = useState("");
  const stopAll = useRef(false);
  // The search-all loop runs across renders, so it reads results from here.
  const latest = useRef(results);
  latest.current = results;
  const [searchingAll, setSearchingAll] = useState(false);

  useEffect(() => {
    listenForStatus();
    statusSink = setStatus;
    window.electron
      .invoke(ELECTRON_COMMANDS.LOCAL_AI_STATUS)
      .then((r: { model: string | null; canStart: boolean }) => {
        setAiModel(r.model);
        setCanStartAi(r.canStart);
      })
      .catch(() => setAiModel(null));
    return () => {
      statusSink = null;
    };
  }, []);

  /** Images under 500px on a side are the ones worth replacing. */
  const isSmall = (image: string) => {
    const size = sizes[image];
    return !size || Math.min(size[0], size[1]) < 500;
  };
  const list = onlySmall ? matched.filter(isSmall) : matched;

  const startAi = async () => {
    setStartingAi(true);
    const r: { model: string | null; error?: string } = await window.electron.invoke(
      ELECTRON_COMMANDS.START_LOCAL_AI,
    );
    setStartingAi(false);
    setAiModel(r.model);
    if (!r.model) {
      setStatus(
        r.error ??
          "LM Studio started, but has no vision model. Download one (e.g. Qwen3.5-9B) in LM Studio.",
      );
    }
  };

  const search = async (image: string) => {
    setResults((r) => ({ ...r, [image]: "searching" }));
    const result: FindCandidatesResult = await window.electron.invoke(
      ELECTRON_COMMANDS.FIND_CANDIDATES,
      { imagePath: image, product: products[image] },
    );
    setResults((r) => ({ ...r, [image]: result }));
    return result;
  };

  const searchAll = async () => {
    stopAll.current = false;
    setSearchingAll(true);
    try {
      for (const image of list) {
        if (stopAll.current) break;
        // Skip images already searched (or being searched) without error.
        const existing = latest.current[image];
        if (existing === "searching") continue;
        if (existing && !existing.error) continue;
        if (replacements[image]) continue;
        setSelected(image);
        const result = await search(image);
        // A CAPTCHA that wasn't solved stops the run.
        if (result.error?.includes("CAPTCHA")) break;
      }
    } finally {
      setSearchingAll(false);
      setStatus("");
    }
  };

  const use = async (image: string, candidate: ImageCandidate) => {
    setBusy(candidate.url);
    const r: { path: string | null; error?: string } = await window.electron.invoke(
      ELECTRON_COMMANDS.USE_CANDIDATE,
      { imagePath: image, url: candidate.url, sku: products[image]?.sku },
    );
    setBusy("");
    if (r.path) setReplacements({ ...replacements, [image]: r.path });
    else setStatus(`Couldn't use that image: ${r.error}`);
  };

  const revert = (image: string) => {
    const next = { ...replacements };
    delete next[image];
    setReplacements(next);
  };

  const product = products[selected];
  const result = results[selected];
  const replacedCount = matched.filter((i) => replacements[i]).length;

  const chip = (image: string) => {
    const r = results[image];
    if (replacements[image]) return <span className="text-pd-teal">Higher-res</span>;
    if (r === "searching") return <Loader2Icon className="h-3 w-3 animate-spin" />;
    if (!r) return <span className="text-pd-muted2">Not searched</span>;
    if (r.error) return <span className="text-pd-red">Error</span>;
    const good = r.candidates.filter((c) => !c.ai || c.ai.same).length;
    return r.candidates.length === 0 ? (
      <span className="text-pd-muted2">None found</span>
    ) : (
      <span className="font-bold text-pd-ink">
        {good} match{good === 1 ? "" : "es"}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-pd-surface3">
      {/* TOOLBAR */}
      <div className="flex flex-wrap items-center gap-3 border-b border-pd-line bg-pd-card px-5 py-3">
        <div className="flex items-center gap-2">
          <ImageUpIcon className="h-4 w-4 text-pd-navy" />
          <p className="pd-display text-lg">Find higher-res images</p>
        </div>
        <span className="text-xs text-pd-muted">
          {replacedCount > 0 && `${replacedCount} replaced · `}
          <span
            title={
              aiModel
                ? "Candidates are compared with your image by the vision model loaded in LM Studio."
                : "Start LM Studio's local server with a vision model loaded (e.g. Qwen3.5-9B) to have candidates checked."
            }
          >
            <SparklesIcon className="mr-1 inline h-3 w-3" />
            {aiModel === undefined
              ? "Checking local AI"
              : aiModel
                ? `Local AI: ${aiModel}`
                : "Local AI off (start LM Studio's server)"}
          </span>
        </span>
        {aiModel === null && canStartAi && (
          <button
            className="pd-btn-secondary py-1.5"
            onClick={startAi}
            disabled={startingAi}
          >
            {startingAi ? (
              <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <SparklesIcon className="h-3.5 w-3.5" />
            )}
            Start local AI
          </button>
        )}
        <p className="min-w-0 flex-1 truncate text-xs text-pd-muted">{status}</p>
        <button
          className="pd-btn-secondary"
          onClick={() => window.electron.invoke(ELECTRON_COMMANDS.SHOW_SEARCH_WINDOW)}
        >
          <ExternalLinkIcon className="h-3.5 w-3.5" /> Search window
        </button>
        {searchingAll ? (
          <button
            className="pd-btn-secondary"
            onClick={() => {
              stopAll.current = true;
            }}
          >
            <SquareIcon className="h-3.5 w-3.5" /> Stop after this one
          </button>
        ) : (
          <button
            className="pd-btn-secondary"
            onClick={searchAll}
            disabled={list.length === 0}
          >
            <SearchIcon className="h-3.5 w-3.5" /> Search all {list.length}
          </button>
        )}
        <button className="pd-btn-primary py-2" onClick={onClose}>
          Done
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* PRODUCT LIST */}
        <div className="flex w-[300px] shrink-0 flex-col border-r border-pd-line bg-pd-card">
          <label className="flex items-center gap-2 border-b border-pd-line px-4 py-2 text-xs text-pd-muted">
            <input
              type="checkbox"
              checked={onlySmall}
              onChange={(e) => setOnlySmall(e.target.checked)}
            />
            Only images under 500px ({matched.filter(isSmall).length})
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.map((image) => (
              <button
                key={image}
                onClick={() => setSelected(image)}
                className={`flex w-full items-center gap-3 border-b border-pd-line px-3 py-2 text-left hover:bg-pd-surface3 ${
                  selected === image ? "bg-pd-blue" : ""
                }`}
              >
                <img
                  src={fileUrl(replacements[image] ?? image)}
                  loading="lazy"
                  alt=""
                  onLoad={(e) => {
                    if (replacements[image]) return;
                    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                    setSizes((s) => (s[image] ? s : { ...s, [image]: [w, h] }));
                  }}
                  className="checker h-10 w-10 shrink-0 rounded-[8px] object-contain"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-pd-ink">
                    {products[image].sku || baseName(image)}
                  </span>
                  <span className="block truncate text-[0.66rem] text-pd-muted">
                    {products[image].title || baseName(image)}
                  </span>
                </span>
                <span className="shrink-0 text-[0.66rem]">{chip(image)}</span>
              </button>
            ))}
            {list.length === 0 && (
              <p className="p-4 text-xs text-pd-muted">
                {matched.length === 0
                  ? "No images matched the CSV."
                  : "Every matched image is already at least 500px."}
              </p>
            )}
          </div>
        </div>

        {/* SELECTED PRODUCT */}
        {product ? (
          <div className="min-w-0 flex-1 overflow-y-auto p-6">
            <div className="flex flex-wrap items-start gap-6">
              <div className="w-[220px] shrink-0">
                <p className="pd-label mb-2">
                  {replacements[selected] ? "Using" : "Your image"}
                </p>
                <img
                  src={fileUrl(replacements[selected] ?? selected)}
                  alt=""
                  className="checker h-[220px] w-[220px] rounded-[16px] border border-pd-line object-contain"
                />
                <p className="mt-2 text-xs text-pd-muted">
                  {sizes[selected] && !replacements[selected]
                    ? `${sizes[selected][0]} × ${sizes[selected][1]} px`
                    : ""}
                </p>
                {replacements[selected] && (
                  <button
                    className="pd-btn-secondary mt-2"
                    onClick={() => revert(selected)}
                  >
                    <RotateCcwIcon className="h-3.5 w-3.5" /> Use original
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="pd-display text-2xl">
                  {product.title || baseName(selected)}
                </p>
                <p className="mt-1 text-xs text-pd-muted">
                  SKU {product.sku || "—"} · {baseName(selected)}
                  {product.productUrl && (
                    <>
                      {" · "}
                      <a
                        href={product.productUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-pd-link underline-offset-2 hover:underline"
                      >
                        product page
                      </a>
                    </>
                  )}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    className="pd-btn-primary py-2"
                    disabled={result === "searching"}
                    onClick={() => search(selected)}
                  >
                    {result === "searching" ? (
                      <Loader2Icon className="h-4 w-4 animate-spin" />
                    ) : (
                      <SearchIcon className="h-4 w-4" />
                    )}
                    {result && result !== "searching" ? "Search again" : "Search"}
                  </button>
                </div>
                {!product.title && (
                  <p className="mt-3 text-xs text-pd-muted2">
                    This CSV has no product titles, so only a reverse image
                    search is run. Attach the product export for title
                    searches too.
                  </p>
                )}
                {result && result !== "searching" && result.error && (
                  <p className="mt-3 text-xs text-pd-red">{result.error}</p>
                )}
              </div>
            </div>

            {/* CANDIDATES */}
            {result && result !== "searching" && !result.error && (
              <div className="mt-8">
                <p className="pd-label mb-3">
                  {result.candidates.length === 0
                    ? "No larger versions found"
                    : `${result.candidates.length} larger version${result.candidates.length === 1 ? "" : "s"} found`}
                  {result.candidates.length > 0 &&
                    !result.aiChecked &&
                    " · not checked by local AI"}
                </p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                  {result.candidates.map((c) => {
                    return (
                      <div
                        key={c.url}
                        className={`pd-panel overflow-hidden ${
                          c.ai && !c.ai.same ? "opacity-60" : ""
                        }`}
                      >
                        <img
                          src={c.thumb}
                          alt=""
                          className="checker h-[180px] w-full object-contain"
                        />
                        <div className="space-y-1.5 p-3">
                          <p className="text-sm font-bold text-pd-ink">
                            {c.width} × {c.height} px
                          </p>
                          <p className="truncate text-[0.7rem] text-pd-muted" title={c.url}>
                            {c.host} · {c.via === "lens" ? "reverse search" : "title search"}
                          </p>
                          <AiBadge ai={c.ai} />
                          {c.ai?.note && (
                            <p className="text-[0.66rem] leading-snug text-pd-muted2">
                              {c.ai.note}
                            </p>
                          )}
                          <button
                            className="pd-btn-secondary w-full"
                            disabled={busy !== ""}
                            onClick={() => use(selected, c)}
                          >
                            {busy === c.url ? (
                              <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckIcon className="h-3.5 w-3.5" />
                            )}
                            Use this
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {result.candidates.length > 0 && (
                  <p className="mt-4 text-[0.7rem] text-pd-muted2">
                    Check you&apos;re allowed to use an image before swapping it
                    in. Manufacturer and own-brand sites are the safest sources.
                    Chosen images are saved in a _higher-res folder next to the
                    originals, with their sources listed in sources.csv.
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-pd-muted">
            <XIcon className="mr-2 h-4 w-4" /> No product selected
          </div>
        )}
      </div>
    </div>
  );
}
