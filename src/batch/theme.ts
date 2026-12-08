import type { EagleTheme } from "@/components/EagleThemeWrapper";
import { eagleThemeBgColors, lightOrDark } from "@/components/eagleThemeColors";
import { useEffect, useState } from "react";

function resolveTheme(theme: string): EagleTheme {
  if (theme === "Auto") return eagle.app.isDarkColors() ? "GRAY" : "LIGHT";
  return theme as EagleTheme;
}

/**
 * Theme and readiness for the batch window; the inspector keeps its own useEaglePlugin.
 * Paints the whole document (not just the React root) so window edges and native
 * controls follow the Eagle theme.
 */
export function useBatchHost() {
  const [theme, setTheme] = useState<EagleTheme | null>(null);

  useEffect(() => {
    eagle.onPluginCreate(() => {
      document.documentElement.lang = eagle.app.locale.replace("_", "-");
      setTheme(resolveTheme(eagle.app.theme));
    });
    eagle.onThemeChanged((theme) => setTheme(resolveTheme(theme)));
  }, []);

  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement.style;
    root.backgroundColor = eagleThemeBgColors[theme];
    // Lets overlays (the scroll fade) blend into the window background.
    root.setProperty("--window-bg", eagleThemeBgColors[theme]);
    root.colorScheme = lightOrDark(theme);
  }, [theme]);

  return theme;
}
