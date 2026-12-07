import prepareNext from "electron-next";
import { autoUpdater } from "electron-updater";
import log from "electron-log";
import { app, ipcMain, protocol, shell } from "electron";
import { ELECTRON_COMMANDS } from "../common/electron-commands";
import logit from "./utils/logit";
import openFolder from "./commands/open-folder";
import stop from "./commands/stop";
import selectFolder from "./commands/select-folder";
import selectFile from "./commands/select-file";
import getModelsList from "./commands/get-models-list";
import customModelsSelect from "./commands/custom-models-select";
import imageUpscayl from "./commands/image-upscayl";
import { applyThemeMode, createMainWindow } from "./main-window";
import electronIsDev from "electron-is-dev";
import { execPath, modelsPath } from "./utils/get-resource-paths";
import batchUpscayl from "./commands/batch-upscayl";
import doubleUpscayl from "./commands/double-upscayl";
import autoUpdate from "./commands/auto-update";
import { FEATURE_FLAGS } from "../common/feature-flags";
import settings from "electron-settings";
import pasteImage from "./commands/paste-image";
import convertImage from "./commands/convert-image";
import { detectText } from "./utils/detect-text";
import {
  findCandidates,
  localAiStatus,
  matchCsv,
  showSearchWindow,
  selectCsv,
  startLocalAi,
  useCandidate,
} from "./commands/better-images";
import path from "path";
import {
  getResults,
  resolveInputs,
  selectFiles,
  showInFolder,
} from "./commands/inputs-and-results";

// The app was renamed (Upscayl -> Paramount Upscaler), which would move its
// data folder and lose saved settings. Keep using the original folder.
app.setPath("userData", path.join(app.getPath("appData"), "Upscayl"));

// INITIALIZATION
log.initialize({ preload: true });

app.on("ready", async () => {
  await prepareNext("./renderer");

  app.whenReady().then(() => {
    protocol.registerFileProtocol("file", (request, callback) => {
      const pathname = decodeURI(request.url.replace("file:///", ""));
      callback(pathname);
    });
    protocol.registerFileProtocol("public", (request, callback) => {
      const filePath = decodeURI(request.url.replace("public:///", ""));
      const asarPath = path.join(
        app.getAppPath(),
        "renderer",
        process.env.NODE_ENV === "development" ? "public" : "out",
        filePath,
      );
      callback(asarPath);
    });
    logit("🚃 App Path: ", app.getAppPath());
  });

  createMainWindow();

  log.info(
    "🆙 Upscayl version:",
    app.getVersion(),
    FEATURE_FLAGS.APP_STORE_BUILD ? "MAC-APP-STORE" : "FOSS",
  );
  log.info("🚀 UPSCAYL EXEC PATH: ", execPath);
  log.info("🚀 MODELS PATH: ", modelsPath);

  let closeAccess;
  const folderBookmarks = await settings.get("folder-bookmarks");
  if (FEATURE_FLAGS.APP_STORE_BUILD && folderBookmarks) {
    logit("🚨 Folder Bookmarks: ", folderBookmarks);
    try {
      closeAccess = app.startAccessingSecurityScopedResource(
        folderBookmarks as string,
      );
    } catch (error) {
      logit("📁 Folder Bookmarks Error: ", error);
    }
  }
});

// Quit the app once all windows are closed
app.on("window-all-closed", () => {
  app.quit();
});

// ! ENABLE THIS FOR MACOS APP STORE BUILD
if (FEATURE_FLAGS.APP_STORE_BUILD) {
  logit("🚀 APP STORE BUILD ENABLED");
  app.commandLine.appendSwitch("in-process-gpu");
}

ipcMain.on(ELECTRON_COMMANDS.STOP, stop);

ipcMain.on(ELECTRON_COMMANDS.OPEN_FOLDER, openFolder);

// Opens the folder holding main.log (Windows: %APPDATA%Upscayllogs).
// The full log survives restarts, unlike the in-app log panel.
ipcMain.on(ELECTRON_COMMANDS.OPEN_LOG_FOLDER, () => {
  const logFile = log.transports.file.getFile().path;
  logit("📂 Opening log folder: ", path.dirname(logFile));
  shell.openPath(path.dirname(logFile));
});

ipcMain.handle(ELECTRON_COMMANDS.SELECT_FOLDER, selectFolder);

ipcMain.handle(ELECTRON_COMMANDS.SELECT_FILE, selectFile);

ipcMain.handle(ELECTRON_COMMANDS.SELECT_FILES, selectFiles);

ipcMain.handle(ELECTRON_COMMANDS.RESOLVE_INPUTS, resolveInputs);

ipcMain.handle(ELECTRON_COMMANDS.GET_RESULTS, getResults);

ipcMain.on(ELECTRON_COMMANDS.SHOW_IN_FOLDER, showInFolder);

ipcMain.on(ELECTRON_COMMANDS.GET_MODELS_LIST, getModelsList);

ipcMain.handle(
  ELECTRON_COMMANDS.SELECT_CUSTOM_MODEL_FOLDER,
  customModelsSelect,
);

ipcMain.on(ELECTRON_COMMANDS.UPSCAYL, imageUpscayl);

ipcMain.on(ELECTRON_COMMANDS.FOLDER_UPSCAYL, batchUpscayl);

ipcMain.on(ELECTRON_COMMANDS.DOUBLE_UPSCAYL, doubleUpscayl);

ipcMain.on(ELECTRON_COMMANDS.PASTE_IMAGE, pasteImage);

ipcMain.handle(ELECTRON_COMMANDS.CONVERT_IMAGE, convertImage);
ipcMain.handle(ELECTRON_COMMANDS.SELECT_CSV, selectCsv);
ipcMain.handle(ELECTRON_COMMANDS.CSV_MATCH, matchCsv);
ipcMain.handle(ELECTRON_COMMANDS.FIND_CANDIDATES, findCandidates);
ipcMain.handle(ELECTRON_COMMANDS.USE_CANDIDATE, useCandidate);
ipcMain.handle(ELECTRON_COMMANDS.LOCAL_AI_STATUS, localAiStatus);
ipcMain.handle(ELECTRON_COMMANDS.START_LOCAL_AI, startLocalAi);
ipcMain.handle(ELECTRON_COMMANDS.SHOW_SEARCH_WINDOW, showSearchWindow);
ipcMain.handle(
  ELECTRON_COMMANDS.DETECT_TEXT,
  async (_event, imagePath: string) => {
    try {
      return { boxes: await detectText(imagePath) };
    } catch (error) {
      log.error("❌ Text detection failed: ", error);
      return { boxes: [], error: String(error) };
    }
  },
);

ipcMain.on(ELECTRON_COMMANDS.SET_THEME, (_event, mode: unknown) =>
  applyThemeMode(mode),
);

ipcMain.handle("get-gpu-info", async () => {
  try {
    return await app.getGPUInfo("complete");
  } catch (error) {
    console.error("Failed to get GPU info:", error);
    return null;
  }
});

ipcMain.handle("get-app-version", () => {
  return `${app.getVersion()} ${
    FEATURE_FLAGS.APP_STORE_BUILD ? "MAC-APP-STORE" : "FOSS"
  }`;
});

if (!FEATURE_FLAGS.APP_STORE_BUILD) {
  autoUpdater.on("update-downloaded", autoUpdate);
}
