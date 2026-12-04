import { app, BrowserWindow, nativeTheme, shell } from "electron";
import settings from "electron-settings";
import { getPlatform } from "./utils/get-device-specs";
import { join } from "path";
import { ELECTRON_COMMANDS } from "../common/electron-commands";
import { fetchLocalStorage } from "./utils/config-variables";
import electronIsDev from "electron-is-dev";
import { format } from "url";
import { autoUpdater } from "electron-updater";

let mainWindow: BrowserWindow | undefined;

type ThemeMode = "system" | "light" | "dark";
const THEME_SETTING = "pdThemeMode";
// Page backgrounds for each mode, so the window doesn't flash white
// before a dark page has loaded.
const WINDOW_BACKGROUND = { light: "#ffffff", dark: "#070b1f" };

const windowBackground = () =>
  nativeTheme.shouldUseDarkColors
    ? WINDOW_BACKGROUND.dark
    : WINDOW_BACKGROUND.light;

/**
 * Sets light, dark or system mode for the native window (title bar,
 * background) and remembers it for the next launch.
 */
const applyThemeMode = (mode: unknown) => {
  if (mode !== "system" && mode !== "light" && mode !== "dark") return;
  nativeTheme.themeSource = mode;
  mainWindow?.setBackgroundColor(windowBackground());
  try {
    settings.setSync(THEME_SETTING, mode);
  } catch {
    // Not remembering it only means a brief flash on the next launch.
  }
};

const createMainWindow = () => {
  try {
    const saved = settings.getSync(THEME_SETTING) as ThemeMode | undefined;
    if (saved === "system" || saved === "light" || saved === "dark") {
      nativeTheme.themeSource = saved;
    }
  } catch {
    // No saved theme yet: follow the system.
  }

  console.log("📂 DIRNAME", __dirname);
  console.log("🚃 App Path: ", app.getAppPath());

  mainWindow = new BrowserWindow({
    icon: join(__dirname, "build", "icon.png"),
    width: 1300,
    height: 940,
    minHeight: 500,
    minWidth: 600,
    show: false,
    backgroundColor: windowBackground(),
    webPreferences: {
      nodeIntegration: true,
      nodeIntegrationInWorker: true,
      webSecurity: false,
      preload: join(__dirname, "preload.js"),
    },
    titleBarStyle: getPlatform() === "mac" ? "hiddenInset" : "default",
  });

  const url = electronIsDev
    ? "http://localhost:8000"
    : format({
        pathname: join(__dirname, "../../renderer/out/index.html"),
        protocol: "file:",
        slashes: true,
      });

  mainWindow.loadURL(url);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.once("ready-to-show", () => {
    if (!mainWindow) return;
    mainWindow.show();
  });

  fetchLocalStorage();

  // Auto-update is off: it would replace this build with the official
  // Upscayl release from GitHub.
  console.log("🚀 Auto update disabled in this build");

  mainWindow.webContents.send(ELECTRON_COMMANDS.OS, getPlatform());

  mainWindow.setMenuBarVisibility(false);
};

const getMainWindow = () => {
  return mainWindow;
};

export { applyThemeMode, createMainWindow, getMainWindow };
