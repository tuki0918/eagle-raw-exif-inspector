import { eagleThemeBgColors } from "@/components/eagleThemeColors";
import type { PropsWithChildren } from "react";

export type EagleTheme =
  | "LIGHT"
  | "LIGHTGRAY"
  | "GRAY"
  | "DARK"
  | "BLUE"
  | "PURPLE";

const EagleThemeWrapper = ({
  theme,
  children,
}: PropsWithChildren<{ theme: EagleTheme }>) => (
  <div
    style={{
      backgroundColor: eagleThemeBgColors[theme],
      minHeight: 200,
      padding: 16,
    }}
  >
    {children}
  </div>
);

export default EagleThemeWrapper;
