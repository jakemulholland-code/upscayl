"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EraserIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import { sanitizePath } from "@common/sanitize-path";

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const MAX_UNDO = 15;

/**
 * Full-screen editor for marking areas (logos, labels) to remove. The user
 * paints over each image; the strokes are kept per image as a PNG data URL
 * the same size as the image, whose opaque pixels mark what to fill in.
 */
export function RemoveAreaEditor({
  images,
  masks,
  onChange,
  onClose,
}: {
  images: string[];
  masks: Record<string, string>;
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

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const undo = useRef<ImageData[]>([]);
  const masksRef = useRef(masks);
  masksRef.current = masks;

  const image = images[index];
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
      maskImg.onload = () =>
        ctx.drawImage(maskImg, 0, 0, canvas.width, canvas.height);
      maskImg.src = saved;
    }
    setLoaded(true);
  };

  useEffect(() => setLoaded(false), [image]);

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
            key={image}
            ref={imgRef}
            src={"file:///" + sanitizePath(image)}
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
        Paint over each logo or label. Marked areas are filled in with AI
        before upscaling.
        {markedCount > 0 &&
          ` ${markedCount} image${markedCount === 1 ? "" : "s"} marked.`}{" "}
        <span className="text-pd-muted2">
          [ and ] change the brush · Ctrl+Z undoes · arrow keys switch image
        </span>
      </p>
    </div>
  );
}
