import { sanitizePath } from "@common/sanitize-path";

export const formatBytes = (bytes: number | null) => {
  if (bytes === null) return "–";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatSize = (width: number | null, height: number | null) =>
  width && height ? `${width}×${height}` : "–";

export const fileUrl = (path: string) => "file:///" + sanitizePath(path);
