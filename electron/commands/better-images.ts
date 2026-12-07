import { execFile } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { BrowserWindow, dialog } from "electron";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import {
  CsvMatchResult,
  FindCandidatesResult,
  ImageCandidate,
  ProductRow,
} from "../../common/types/types";
import { getMainWindow } from "../main-window";
import { parseCsv } from "../utils/csv";
import logit from "../utils/logit";

sharp.cache(false);

// ---------------------------------------------------------------------------
// CSV matching
// ---------------------------------------------------------------------------

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ");

const COLUMN_NAMES = {
  sku: ["sku", "id", "offer id", "offerid", "item id", "product id", "variant sku", "mpn"],
  title: ["title", "product title", "name", "product name"],
  imageUrl: ["main image link", "image link", "image url", "image", "image src", "url", "src"],
  productUrl: ["product url", "link", "product link", "page url"],
  filename: ["filename", "file name", "file"],
};

const findColumn = (headers: string[], names: string[], taken: Set<number>) => {
  const normalised = headers.map(norm);
  for (const name of names) {
    const i = normalised.indexOf(name);
    if (i >= 0 && !taken.has(i)) {
      taken.add(i);
      return i;
    }
  }
  return -1;
};

/** The same clean-up the image download script applies to file names. */
const safeStem = (s: string) =>
  s.replace(/[^\w\-.]+/g, "_").replace(/^[._]+|[._]+$/g, "").slice(0, 120);

const stemOf = (file: string) => path.parse(file).name.toLowerCase();

const urlStem = (url: string) => {
  try {
    return stemOf(decodeURIComponent(new URL(url).pathname));
  } catch {
    return "";
  }
};

/**
 * Reads a product CSV (a Merchant Center export, a product feed or the image
 * download log) and matches its rows to images by file name: the SKU, the
 * file name column, or the name of the image URL's file.
 */
export const matchCsv = async (
  _event: unknown,
  { csvPath, images }: { csvPath: string; images: string[] },
): Promise<CsvMatchResult> => {
  const csvName = path.basename(csvPath);
  try {
    const rows = parseCsv(fs.readFileSync(csvPath, "utf8"));
    if (rows.length < 2) {
      return { csvName, rowCount: 0, columns: {}, matches: {}, error: "The CSV has no rows." };
    }
    const headers = rows[0];
    const taken = new Set<number>();
    const col = {
      sku: findColumn(headers, COLUMN_NAMES.sku, taken),
      title: findColumn(headers, COLUMN_NAMES.title, taken),
      imageUrl: findColumn(headers, COLUMN_NAMES.imageUrl, taken),
      productUrl: findColumn(headers, COLUMN_NAMES.productUrl, taken),
      filename: findColumn(headers, COLUMN_NAMES.filename, taken),
    };
    const get = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");

    const byKey = new Map<string, ProductRow>();
    for (const row of rows.slice(1)) {
      const product: ProductRow = {
        sku: get(row, col.sku),
        title: get(row, col.title),
        imageUrl: get(row, col.imageUrl),
        productUrl: get(row, col.productUrl),
      };
      const keys = [
        product.sku && safeStem(product.sku).toLowerCase(),
        product.sku.toLowerCase(),
        get(row, col.filename) && stemOf(get(row, col.filename)),
        product.imageUrl && urlStem(product.imageUrl),
      ].filter(Boolean) as string[];
      for (const key of keys) if (!byKey.has(key)) byKey.set(key, product);
    }

    const matches: Record<string, ProductRow> = {};
    for (const image of images) {
      const product = byKey.get(stemOf(image));
      if (product) matches[image] = product;
    }
    const name = (i: number) => (i >= 0 ? headers[i] : undefined);
    logit("📄 CSV matched: ", csvName, Object.keys(matches).length, "of", images.length);
    return {
      csvName,
      rowCount: rows.length - 1,
      columns: {
        sku: name(col.sku),
        title: name(col.title),
        imageUrl: name(col.imageUrl),
        productUrl: name(col.productUrl),
      },
      matches,
    };
  } catch (error) {
    logit("❌ Could not read CSV: ", csvPath, error);
    return { csvName, rowCount: 0, columns: {}, matches: {}, error: String(error) };
  }
};

// ---------------------------------------------------------------------------
// Search window (Google, with the user solving any CAPTCHA)
// ---------------------------------------------------------------------------

/**
 * A persistent profile keeps Google's cookies between searches and app
 * restarts, including the pass Google sets once a CAPTCHA is solved
 * (GOOGLE_ABUSE_EXEMPTION), so it isn't asked for every time.
 */
const PARTITION = "persist:image-search";
const CAPTCHA_MINUTES = 5;

let searchWindow: BrowserWindow | null = null;

const status = (message: string) => {
  getMainWindow()?.webContents.send(ELECTRON_COMMANDS.BETTER_IMAGES_STATUS, message);
};

const getSearchWindow = () => {
  if (!searchWindow || searchWindow.isDestroyed()) {
    searchWindow = new BrowserWindow({
      width: 1100,
      height: 850,
      show: false,
      title: "Image search",
      autoHideMenuBar: true,
      webPreferences: {
        partition: PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    searchWindow.on("closed", () => {
      searchWindow = null;
    });
  }
  return searchWindow;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const load = async (win: BrowserWindow, url: string) => {
  try {
    await win.loadURL(url);
  } catch (error) {
    // Redirects (consent, Lens) can abort the first load; the page still
    // ends up loaded.
    logit("ℹ️ Search page load: ", String(error));
  }
  await wait(1200);
};

const isBlocked = async (win: BrowserWindow) => {
  if (win.webContents.getURL().includes("/sorry/")) return true;
  try {
    return await win.webContents.executeJavaScript(
      `!!document.querySelector("#captcha-form, iframe[src*='recaptcha']")`,
    );
  } catch {
    return false;
  }
};

/** Clicks "Reject all" on Google's cookie consent if it's shown. */
const rejectConsent = async (win: BrowserWindow) => {
  const clicked = await win.webContents
    .executeJavaScript(
      `(() => {
        const b = [...document.querySelectorAll("button, input[type=submit]")]
          .find(el => /^\\s*reject all\\s*$/i.test(el.innerText || el.value || ""));
        if (b) { b.click(); return true; }
        return false;
      })()`,
    )
    .catch(() => false);
  if (clicked) {
    logit("🍪 Rejected Google cookie consent");
    await wait(2500);
  }
};

/**
 * Loads a Google page. If Google asks for a CAPTCHA, shows the window so
 * the user can solve it and waits for them (up to 5 minutes).
 */
const loadGoogle = async (win: BrowserWindow, url: string) => {
  await load(win, url);
  await rejectConsent(win);
  if (!(await isBlocked(win))) return true;
  status(
    `Google is asking for a CAPTCHA. Solve it in the Image search window and the search carries on (waiting up to ${CAPTCHA_MINUTES} minutes).`,
  );
  win.show();
  win.focus();
  const deadline = Date.now() + CAPTCHA_MINUTES * 60_000;
  while (Date.now() < deadline) {
    await wait(2000);
    if (win.isDestroyed()) return false;
    if (!(await isBlocked(win))) {
      status("CAPTCHA solved, carrying on.");
      await wait(1500);
      return true;
    }
  }
  return false;
};

type Found = { url: string; width: number; height: number; via: "lens" | "title" };

const SKIP_HOSTS = /(^|\.)(gstatic\.com|google\.[a-z.]+|googleusercontent\.com|ggpht\.com|youtube\.com|ytimg\.com)$/i;

/**
 * Google's image results carry each original image as ["url",height,width]
 * in the page's data. Thumbnails (gstatic) and Google's own assets are
 * skipped.
 */
const extractImages = async (win: BrowserWindow, via: Found["via"]): Promise<Found[]> => {
  const html: string = await win.webContents
    .executeJavaScript("document.documentElement.outerHTML")
    .catch(() => "");
  const found: Found[] = [];
  const seen = new Set<string>();
  const re = /\["(https?:\/\/[^"]{8,2000}?)",(\d{2,5}),(\d{2,5})\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let url: string;
    try {
      url = JSON.parse(`"${m[1]}"`);
      const host = new URL(url).hostname;
      if (SKIP_HOSTS.test(host)) continue;
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    found.push({ url, height: Number(m[2]), width: Number(m[3]), via });
  }
  return found;
};

// ---------------------------------------------------------------------------
// Downloading and checking candidates
// ---------------------------------------------------------------------------

const cacheDir = path.join(os.tmpdir(), "paramount-upscaler-candidates");
const cachePath = (url: string) =>
  path.join(cacheDir, crypto.createHash("sha1").update(url).digest("hex"));

const MAX_BYTES = 25 * 1024 * 1024;

const download = async (url: string): Promise<Buffer | null> => {
  const file = cachePath(url);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      redirect: "follow",
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_BYTES) return null;
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, buffer);
    return buffer;
  } catch (error) {
    logit("⚠️ Could not download candidate: ", url, String(error));
    return null;
  }
};

const jpegDataUrl = async (input: Buffer | string, size: number) =>
  "data:image/jpeg;base64," +
  (
    await sharp(input)
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize(size, size, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer()
  ).toString("base64");

/** LM Studio's server: 1234 is its default, 1235 its next free port. */
const LM_STUDIO_PORTS = [1234, 1235];
let lmStudio = `http://127.0.0.1:${LM_STUDIO_PORTS[0]}`;

/** The vision model loaded in LM Studio, if LM Studio's server is running. */
const findVisionModel = async (): Promise<string | null> => {
  for (const port of LM_STUDIO_PORTS) {
    try {
      const base = `http://127.0.0.1:${port}`;
      const response = await fetch(`${base}/api/v0/models`, {
        signal: AbortSignal.timeout(1500),
      });
      const { data } = (await response.json()) as {
        data: { id: string; type: string; state: string }[];
      };
      const vision = data.filter((m) => m.type === "vlm");
      const model = (vision.find((m) => m.state === "loaded") ?? vision[0])?.id;
      if (model) {
        lmStudio = base;
        return model;
      }
    } catch {
      // Not running on this port.
    }
  }
  return null;
};

const askSameProduct = async (
  model: string,
  title: string,
  original: string,
  candidate: string,
): Promise<ImageCandidate["ai"]> => {
  const prompt =
    `Image 1 is our product photo${title ? ` of "${title}"` : ""}. ` +
    "Is image 2 a photo of exactly the same product (same shape, size, colour, " +
    "fittings and markings)? Ignore background, angle, lighting and image quality. " +
    'Reply with only JSON: {"same": true or false, "confidence": 0 to 1, "note": "under 12 words"}';
  const response = await fetch(`${lmStudio}/v1/chat/completions`, {
    method: "POST",
    signal: AbortSignal.timeout(120_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      // Qwen-style models think first otherwise: 20-60 s instead of ~1 s.
      reasoning_effort: "none",
      max_tokens: 200,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: original } },
            { type: "image_url", image_url: { url: candidate } },
          ],
        },
      ],
    }),
  });
  const json = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = (json.choices?.[0]?.message?.content ?? "").replace(
    /<think>[\s\S]*?<\/think>/g,
    "",
  );
  const match = text.match(/\{[\s\S]*?\}/);
  if (!match) throw new Error(`Unexpected AI reply: ${text.slice(0, 200)}`);
  const parsed = JSON.parse(match[0]);
  return {
    same: !!parsed.same,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
    note: String(parsed.note ?? "").slice(0, 120),
  };
};

const MAX_CANDIDATES = 8;

let queue: Promise<unknown> = Promise.resolve();

/**
 * Looks for larger versions of a product image: a Google Lens reverse
 * search of the product's image URL, then (if that finds too few) a Google
 * Images search for the product title, leaving out the shop's own site.
 * Larger results are downloaded and, when LM Studio is running with a
 * vision model, checked against the original by the local AI.
 */
export { askSameProduct, findVisionModel };

export const findCandidates = (
  _event: unknown,
  { imagePath, product }: { imagePath: string; product: ProductRow },
): Promise<FindCandidatesResult> => {
  const run = queue.then(() => findCandidatesNow(imagePath, product));
  queue = run.catch(() => undefined);
  return run;
};

const findCandidatesNow = async (
  imagePath: string,
  product: ProductRow,
): Promise<FindCandidatesResult> => {
  const meta = await sharp(imagePath).metadata();
  const original = { width: meta.width ?? 0, height: meta.height ?? 0 };
  const originalLongest = Math.max(original.width, original.height);
  const originalAspect = original.width / Math.max(1, original.height);
  const result: FindCandidatesResult = { candidates: [], original, aiChecked: false };

  try {
    const win = getSearchWindow();
    if (!win.isVisible()) win.showInactive();
    let found: Found[] = [];

    const bigEnough = (f: Found) => {
      const aspect = f.width / Math.max(1, f.height);
      return (
        Math.max(f.width, f.height) > originalLongest * 1.15 &&
        Math.min(f.width, f.height) >= 300 &&
        aspect / originalAspect < 2.2 &&
        originalAspect / aspect < 2.2 &&
        f.url !== product.imageUrl
      );
    };

    if (/^https?:\/\//.test(product.imageUrl)) {
      status(`Reverse searching ${product.sku || path.basename(imagePath)} on Google Lens`);
      const lens = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(product.imageUrl)}&hl=en`;
      if (!(await loadGoogle(win, lens))) {
        return { ...result, error: "Google's CAPTCHA wasn't solved in time." };
      }
      found.push(...(await extractImages(win, "lens")));
    }

    if (found.filter(bigEnough).length < 4 && product.title) {
      let exclude = "";
      try {
        exclude = ` -site:${new URL(product.imageUrl || product.productUrl).hostname.replace(/^www\./, "")}`;
      } catch {
        // No shop URL to leave out.
      }
      status(`Searching Google Images for "${product.title}"`);
      const search = `https://www.google.com/search?udm=2&hl=en&q=${encodeURIComponent(product.title + exclude)}`;
      if (!(await loadGoogle(win, search))) {
        return { ...result, error: "Google's CAPTCHA wasn't solved in time." };
      }
      found.push(...(await extractImages(win, "title")));
    }

    const seen = new Set<string>();
    const shortlist = found
      .filter((f) => !seen.has(f.url) && seen.add(f.url))
      .filter(bigEnough)
      .slice(0, MAX_CANDIDATES * 2);
    logit("🔍 Image search found ", found.length, " images, ", shortlist.length, " larger");

    status(`Downloading ${shortlist.length} larger images`);
    for (const f of shortlist) {
      if (result.candidates.length >= MAX_CANDIDATES) break;
      const buffer = await download(f.url);
      if (!buffer) continue;
      try {
        const m = await sharp(buffer).metadata();
        const width = m.width ?? 0;
        const height = m.height ?? 0;
        if (Math.max(width, height) <= originalLongest) continue;
        result.candidates.push({
          url: f.url,
          width,
          height,
          host: new URL(f.url).hostname.replace(/^www\./, ""),
          thumb: await jpegDataUrl(buffer, 320),
          via: f.via,
        });
      } catch {
        // Not an image sharp can read.
      }
    }

    const model = result.candidates.length ? await findVisionModel() : null;
    if (model) {
      const originalData = await jpegDataUrl(imagePath, 448);
      for (let i = 0; i < result.candidates.length; i++) {
        status(`Checking candidate ${i + 1} of ${result.candidates.length} with local AI`);
        const c = result.candidates[i];
        try {
          const data = await jpegDataUrl(fs.readFileSync(cachePath(c.url)), 448);
          c.ai = await askSameProduct(model, product.title, originalData, data);
          result.aiChecked = true;
        } catch (error) {
          logit("⚠️ Local AI check failed: ", String(error));
        }
      }
    }

    const score = (c: ImageCandidate) =>
      (c.ai ? (c.ai.same ? 2 + c.ai.confidence : 1 - c.ai.confidence) : 1.5) * 1e9 +
      c.width * c.height;
    result.candidates.sort((a, b) => score(b) - score(a));
    status("");
    return result;
  } catch (error) {
    logit("❌ Image search failed: ", error);
    status("");
    return { ...result, error: String(error) };
  }
};

/** Brings the search window forward (e.g. to browse results by hand). */
export const showSearchWindow = () => {
  const win = getSearchWindow();
  if (!win.webContents.getURL()) {
    win.loadURL("https://www.google.com/imghp?hl=en").catch(() => undefined);
  }
  win.show();
  win.focus();
};

/** File picker for a product CSV. */
export const selectCsv = async (): Promise<string | null> => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Choose the product CSV",
    properties: ["openFile"],
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  return canceled ? null : filePaths[0] ?? null;
};

const lmsCli = path.join(
  os.homedir(),
  ".lmstudio",
  "bin",
  process.platform === "win32" ? "lms.exe" : "lms",
);

/** Whether LM Studio is running with a vision model, for the UI. */
export const localAiStatus = async () => ({
  model: await findVisionModel(),
  canStart: fs.existsSync(lmsCli),
});

/**
 * Starts LM Studio's local server with its own CLI. LM Studio loads the
 * vision model on the first request (its just-in-time loading).
 */
export const startLocalAi = async () => {
  if (!fs.existsSync(lmsCli)) return { model: null, error: "LM Studio isn't installed." };
  await new Promise<void>((resolve) => {
    execFile(lmsCli, ["server", "start"], { timeout: 60_000 }, (error, stdout, stderr) => {
      logit("🤖 lms server start: ", error ? String(error) : "", stdout, stderr);
      resolve();
    });
  });
  return { model: await findVisionModel() };
};

/**
 * Saves the chosen image next to the original, in a "_higher-res" folder,
 * named like the original (the SKU) so outputs still match. Where it came
 * from is logged to _higher-res/sources.csv.
 */
export const useCandidate = async (
  _event: unknown,
  { imagePath, url, sku }: { imagePath: string; url: string; sku?: string },
): Promise<{ path: string | null; error?: string }> => {
  try {
    const buffer = await download(url);
    if (!buffer) return { path: null, error: "The image couldn't be downloaded." };
    const meta = await sharp(buffer).metadata();
    const dir = path.join(path.dirname(imagePath), "_higher-res");
    fs.mkdirSync(dir, { recursive: true });
    const base = path.parse(imagePath).name;
    const keep = { jpeg: "jpg", png: "png", webp: "webp" } as Record<string, string>;
    const ext = keep[meta.format ?? ""];
    const out = path.join(dir, `${base}.${ext ?? "png"}`);
    if (ext) fs.writeFileSync(out, buffer);
    else await sharp(buffer).png().toFile(out);

    const log = path.join(dir, "sources.csv");
    const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
    if (!fs.existsSync(log)) fs.writeFileSync(log, "file,sku,source_url,width,height\r\n");
    fs.appendFileSync(
      log,
      [path.basename(out), sku ?? "", url, meta.width ?? "", meta.height ?? ""]
        .map((v) => quote(String(v)))
        .join(",") + "\r\n",
    );
    logit("✅ Using higher-res image: ", out, " from ", url);
    return { path: out };
  } catch (error) {
    return { path: null, error: String(error) };
  }
};
