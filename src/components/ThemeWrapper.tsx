import type { EagleTheme } from "@/components/EagleThemeWrapper";
import { lightOrDark } from "@/components/eagleThemeColors";
import type { PropsWithChildren } from "react";

export type Theme = "light" | "dark";

const ThemeWrapper = ({
  theme,
  children,
}: PropsWithChildren<{ theme: EagleTheme }>) => (
  <div data-theme={lightOrDark(theme)}>{children}</div>
);

export default ThemeWrapper;
