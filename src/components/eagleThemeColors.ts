import type { EagleTheme } from "@/components/EagleThemeWrapper";

export const eagleThemeBgColors: Record<EagleTheme, string> = {
  LIGHT: "rgb(248, 248, 249)",
  LIGHTGRAY: "rgb(222, 223, 224)",
  GRAY: "rgb(61, 62, 66)",
  DARK: "rgb(31, 32, 35)",
  BLUE: "rgb(23, 29, 53)",
  PURPLE: "rgb(34, 27, 42)",
};

export function lightOrDark(theme: EagleTheme): "light" | "dark" {
  switch (theme) {
    case "LIGHT":
    case "LIGHTGRAY":
      return "light";
    case "GRAY":
    case "BLUE":
    case "PURPLE":
    case "DARK":
      return "dark";
    default:
      return "light";
  }
}
