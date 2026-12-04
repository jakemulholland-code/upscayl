"use client";
import { useEffect, useState } from "react";
import { useAtom } from "jotai";
import { ThemeMode, themeModeAtom } from "@/atoms/user-settings-atom";
import { ELECTRON_COMMANDS } from "@common/electron-commands";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** "light" or "dark", after resolving "system" against the OS setting. */
const resolve = (mode: ThemeMode): "light" | "dark" =>
  mode === "system"
    ? typeof window !== "undefined" && window.matchMedia(DARK_QUERY).matches
      ? "dark"
      : "light"
    : mode;

/** The chosen mode, what it resolves to now, and a setter. */
export function useTheme() {
  const [mode, setMode] = useAtom(themeModeAtom);
  const [resolved, setResolved] = useState<"light" | "dark">(() =>
    resolve(mode),
  );

  useEffect(() => {
    setResolved(resolve(mode));
    if (mode !== "system") return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setResolved(resolve("system"));
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [mode]);

  return { mode, setMode, resolved };
}

/**
 * Applies the theme to the page (data-theme) and to the native window
 * (title bar and background), keeping them in step with the setting.
 */
export function ThemeApplier() {
  const { mode, resolved } = useTheme();

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-theme",
      resolved === "dark" ? "paramount-dark" : "paramount",
    );
  }, [resolved]);

  useEffect(() => {
    // Lets Windows/macOS draw the title bar to match. In "system" mode the
    // OS setting keeps driving prefers-color-scheme.
    window.electron?.send(ELECTRON_COMMANDS.SET_THEME, mode);
  }, [mode]);

  return null;
}
