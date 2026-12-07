"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EraserIcon,
  Loader2Icon,
  PlusIcon,
  ScanTextIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import { sanitizePath } from "@common/sanitize-path";
import { ELECTRON_COMMANDS } from "@common/electron-commands";

type Box = { x: number; y: number; width: number; height: number; score: number };

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const MAX_UNDO = 15;

/** A detected box grown a little, so marks cover anti-aliased edges. */
const padded = (box: Box, w: number, h: number) => {
  const pad = Math.max(4, Math.round(box.height * 0.25));
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    width: Math.min(w, box.x + box.width + pad) - x,
    height: Math.min(h, box.y + box.height + pad) - y,
  };
};

/**
 * Full-screen editor for marking areas (logos, labels) to remove. The user
 * paints over each image; the strokes are kept per image as a PNG data URL
 * the same size as the image, whose opaque pixels mark what to fill in.
 */
export function RemoveAreaEditor({
  images,
  masks,
  replacements = {},
  onChange,
  onClose,
}: {
  images: string[];
  masks: Record<string, string>;
  /** Higher-res images swapped in for originals; shown instead of them. */
  replacements?: Record<string, string>;
  onChange: (masks: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() => {
    const firstMarked = images.findIndex((image) => masks[image]);
    return firstMarked >= 0 ? firstMarked : 0;
  });
  const [brush, setBrush] = useState(40);
  const [canUndo, setCanUndo] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** Detected text per image path (null while detecting). */
  const [suggestions, setSuggestions] = useState<Record<string, Box[] | null>>({});
  const [detectError, setDetectError] = useState("");
  /** Bumped on every canvas change, so marked suggestions are re-checked. */
  const [version, setVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const undo = useRef<ImageData[]>([]);
  const masksRef = useRef(masks);
  masksRef.current = masks;

  const image = images[index];
  /** The file actually processed: a swapped-in higher-res image, if any. */
  const shown = replacements[image] ?? image;
  const markedCount = images.filter((i) => masks[i]).length;

  // Load the image's saved mask (if any) into the canvas when it's shown.
  const onImageLoad = () => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    undo.current = [];
    setCanUndo(false);
    const saved = masksRef.current[image];
    if (saved) {
      const maskImg = new Image();
      maskImg.onload = () => {
        ctx.drawImage(maskImg, 0, 0, canvas.width, canvas.height);
        setVersion((v) => v + 1);
      };
      maskImg.src = saved;
    }
    setLoaded(true);
  };

  useEffect(() => setLoaded(false), [image]);

  // Look for text (wordmarks, labels) in each image as it's shown.
  useEffect(() => {
    if (shown in suggestions) return;
    setSuggestions((s) => ({ ...s, [shown]: null }));
    setDetectError("");
    window.electron
      .invoke(ELECTRON_COMMANDS.DETECT_TEXT, shown)
      .then((result: { boxes: Box[]; error?: string }) => {
        setSuggestions((s) => ({ ...s, [shown]: result.boxes }));
        if (result.error) setDetectError(result.error);
      })
      .catch((error: unknown) => {
        setSuggestions((s) => ({ ...s, [shown]: [] }));
        setDetectError(String(error));
      });
  }, [shown]);

  const save = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return;
    const ctx = canvas.getContext("2d")!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) {
        painted = true;
        break;
      }
    }
    const next = { ...masksRef.current };
    if (painted) next[image] = canvas.toDataURL("image/png");
    else delete next[image];
    onChange(next);
    setVersion((v) => v + 1);
  }, [image, onChange]);

  /** Canvas pixels per screen pixel. */
  const scale = () => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return rect.width > 0 ? canvas.width / rect.width : 1;
  };

  const toCanvas = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const s = scale();
    return { x: (e.clientX - rect.left) * s, y: (e.clientY - rect.top) * s };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const ctx = canvasRef.current!.getContext("2d")!;
    ctx.strokeStyle = "#ff2d55";
    ctx.fillStyle = "#ff2d55";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = brush * scale();
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!loaded || e.button !== 0) return;
    const canvas = canvasRef.current!;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext("2d")!;
    undo.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undo.current.length > MAX_UNDO) undo.current.shift();
    setCanUndo(true);
    drawing.current = true;
    const p = toCanvas(e);
    last.current = p;
    stroke(p, p);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    setCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (!drawing.current || !last.current) return;
    const p = toCanvas(e);
    stroke(last.current, p);
    last.current = p;
  };

  const endStroke = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    save();
  };

  const undoStroke = () => {
    const canvas = canvasRef.current;
    const previous = undo.current.pop();
    if (!canvas || !previous) return;
    canvas.getContext("2d")!.putImageData(previous, 0, 0);
    setCanUndo(undo.current.length > 0);
    save();
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    undo.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    setCanUndo(true);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    save();
  };

  const pushUndo = () => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    undo.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undo.current.length > MAX_UNDO) undo.current.shift();
    setCanUndo(true);
  };

  /** Whether most of a suggestion is already painted. */
  const isMarked = (box: Box) => {
    const canvas = canvasRef.current;
    if (!canvas || !loaded || canvas.width === 0) return false;
    const r = padded(box, canvas.width, canvas.height);
    if (r.width <= 0 || r.height <= 0) return false;
    const data = canvas
      .getContext("2d")!
      .getImageData(r.x, r.y, r.width, r.height).data;
    let painted = 0;
    let total = 0;
    for (let gy = 1; gy <= 3; gy++) {
      for (let gx = 1; gx <= 5; gx++) {
        const px = Math.floor((r.width * gx) / 6);
        const py = Math.floor((r.height * gy) / 4);
        total++;
        if (data[(py * r.width + px) * 4 + 3] > 0) painted++;
      }
    }
    return painted / total >= 0.8;
  };

  const paintBoxes = (boxes: Box[], on: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas || !loaded || boxes.length === 0) return;
    pushUndo();
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ff2d55";
    for (const box of boxes) {
      const r = padded(box, canvas.width, canvas.height);
      if (on) ctx.fillRect(r.x, r.y, r.width, r.height);
      else ctx.clearRect(r.x, r.y, r.width, r.height);
    }
    save();
  };

  const current = suggestions[shown];
  // Re-check marks whenever the canvas changes.
  const marked = React.useMemo(
    () => (current ?? []).map(isMarked),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, version, loaded],
  );
  const unmarked = (current ?? []).filter((_, i) => !marked[i]);

  const go = (step: number) =>
    setIndex((i) => Math.min(images.length - 1, Math.max(0, i + step)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoStroke();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "[") setBrush((b) => Math.max(5, b - 5));
      else if (e.key === "]") setBrush((b) => Math.min(200, b + 5));
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-pd-surface3">
      {/* TOOLBAR */}
      <div className="flex flex-wrap items-center gap-3 border-b border-pd-line bg-pd-card px-5 py-3">
        <div className="flex items-center gap-2">
          <EraserIcon className="h-4 w-4 text-pd-navy" />
          <p className="pd-display text-lg">Remove logos</p>
        </div>

        {images.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              className="pd-btn-secondary px-2"
              onClick={() => go(-1)}
              disabled={index === 0}
              aria-label="Previous image"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
            <span className="min-w-[70px] text-center text-xs text-pd-muted">
              {index + 1} of {images.length}
            </span>
            <button
              className="pd-btn-secondary px-2"
              onClick={() => go(1)}
              disabled={index === images.length - 1}
              aria-label="Next image"
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        <p className="min-w-0 flex-1 truncate text-xs text-pd-muted">
          {baseName(image)}
          {masks[image] && (
            <span className="ml-2 font-bold text-pd-red">· marked</span>
          )}
        </p>

        <span className="flex items-center gap-1.5 text-xs text-pd-muted">
          <ScanTextIcon className="h-3.5 w-3.5" />
          {current === null || current === undefined ? (
            <>
              <Loader2Icon className="h-3 w-3 animate-spin" /> Looking for text
            </>
          ) : detectError ? (
            <span title={detectError}>Text detection failed</span>
          ) : current.length === 0 ? (
            "No text found"
          ) : (
            `${current.length} text area${current.length === 1 ? "" : "s"} found`
          )}
        </span>
        {current && current.length > 0 && (
          <button
            className="pd-btn-secondary"
            onClick={() => paintBoxes(unmarked, true)}
            disabled={unmarked.length === 0}
          >
            <CheckIcon className="h-3.5 w-3.5" /> Mark all
          </button>
        )}

        <label className="flex items-center gap-2 text-xs text-pd-muted">
          Brush
          <input
            type="range"
            min={5}
            max={200}
            value={brush}
            onChange={(e) => setBrush(Number(e.target.value))}
            className="w-28 accent-[rgb(var(--pd-navy))]"
          />
        </label>
        <button
          className="pd-btn-secondary"
          onClick={undoStroke}
          disabled={!canUndo}
        >
          <Undo2Icon className="h-3.5 w-3.5" /> Undo
        </button>
        <button
          className="pd-btn-secondary"
          onClick={clear}
          disabled={!masks[image]}
        >
          <Trash2Icon className="h-3.5 w-3.5" /> Clear
        </button>
        <button className="pd-btn-primary py-2" onClick={onClose}>
          Done
        </button>
      </div>

      {/* CANVAS */}
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div className="relative max-h-full max-w-full">
          <img
            key={shown}
            ref={imgRef}
            src={"file:///" + sanitizePath(shown)}
            onLoad={onImageLoad}
            draggable={false}
            alt=""
            className="checker block max-h-[calc(100vh-170px)] max-w-full select-none rounded-[12px] object-contain"
          />
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            onPointerLeave={() => setCursor(null)}
            className="absolute inset-0 h-full w-full cursor-none opacity-50"
            style={{ touchAction: "none" }}
          />
          {loaded &&
            canvasRef.current &&
            (current ?? []).map((box, i) => {
              const canvas = canvasRef.current!;
              const r = padded(box, canvas.width, canvas.height);
              const style = {
                left: `${(r.x / canvas.width) * 100}%`,
                top: `${(r.y / canvas.height) * 100}%`,
                width: `${(r.width / canvas.width) * 100}%`,
                height: `${(r.height / canvas.height) * 100}%`,
              };
              return (
                <React.Fragment key={i}>
                  <div
                    className={`pointer-events-none absolute rounded-[4px] border-2 ${
                      marked[i]
                        ? "border-transparent"
                        : "border-dashed border-[#ffd400] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                    }`}
                    style={style}
                  />
                  <button
                    className={`absolute flex -translate-y-full items-center gap-1 rounded-t-[6px] px-1.5 py-0.5 text-[0.66rem] font-bold shadow ${
                      marked[i]
                        ? "bg-[#ff2d55] text-white"
                        : "bg-[#ffd400] text-black"
                    }`}
                    style={{ left: style.left, top: style.top }}
                    onClick={() => paintBoxes([box], !marked[i])}
                    title={marked[i] ? "Unmark this area" : "Mark this area for removal"}
                  >
                    {marked[i] ? (
                      <>
                        <CheckIcon className="h-3 w-3" /> Marked
                      </>
                    ) : (
                      <>
                        <PlusIcon className="h-3 w-3" /> Mark
                      </>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          {cursor && (
            <div
              className="pointer-events-none absolute rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
              style={{
                width: brush,
                height: brush,
                left: cursor.x - brush / 2,
                top: cursor.y - brush / 2,
              }}
            />
          )}
        </div>
      </div>

      <p className="pb-4 text-center text-xs text-pd-muted">
        Paint over each logo or label, or click Mark on the text found
        (yellow boxes). Marked areas are filled in with AI before upscaling.
        {markedCount > 0 &&
          ` ${markedCount} image${markedCount === 1 ? "" : "s"} marked.`}{" "}
        <span className="text-pd-muted2">
          [ and ] change the brush · Ctrl+Z undoes · arrow keys switch image
        </span>
      </p>
    </div>
  );
}
