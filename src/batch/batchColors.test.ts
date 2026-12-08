import { readFileSync } from "node:fs";
import path from "node:path";
import type { EagleTheme } from "@/components/EagleThemeWrapper";
import { eagleThemeBgColors, lightOrDark } from "@/components/eagleThemeColors";

type Rgba = [number, number, number, number];

const css = readFileSync(path.resolve(__dirname, "batch.css"), "utf8");
const sharedCss = readFileSync(path.resolve(__dirname, "../index.css"), "utf8");

/** Resolves `var(--x)` against the shared Eagle schema in index.css. */
function resolve(value: string): string {
  const name = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (!name) return value;
  const found = sharedCss.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1];
  if (!found) throw new Error(`unresolved ${name}`);
  return found.replace(/calc\((\d+) \/ 100\)/, (_, n) => String(n / 100));
}

function tokens(scheme: "light" | "dark"): Record<string, string> {
  const block = css.match(
    new RegExp(`\\[data-theme="${scheme}"\\]\\s*\\{([^}]*)\\}`),
  )?.[1];
  if (!block) throw new Error(`no ${scheme} block`);
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
}

function parse(color: string): Rgba {
  const parts = color.match(/[\d.]+/g)?.map(Number);
  if (!parts || parts.length < 3) throw new Error(`not rgb(a): ${color}`);
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

function over([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
}

function luminance([r, g, b]: Rgba): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: Rgba, bg: Rgba): number {
  const [hi, lo] = [luminance(over(fg, bg)), luminance(bg)].sort(
    (a, b) => b - a,
  );
  return (hi + 0.05) / (lo + 0.05);
}

const themes = Object.keys(eagleThemeBgColors) as EagleTheme[];

describe("batch window colors (WCAG 1.4.3 / 1.4.11)", () => {
  it.each(themes)(
    "%s: text, focus-ring and progress tokens reach 4.5:1 on the window and on the surface",
    (theme) => {
      const values = tokens(lightOrDark(theme));
      const window = parse(eagleThemeBgColors[theme]);
      // Text also sits on tiles, the error list and the textarea (--surface over the window).
      const surface = over(parse(resolve(values["--surface"])), window);
      for (const [where, background] of [
        ["window", window],
        ["surface", surface],
      ] as const)
        for (const name of [
          "--accent-text",
          "--warn",
          "--danger",
          "--ok",
          "--muted",
        ]) {
          expect([
            where,
            name,
            contrast(parse(values[name]), background),
          ]).toEqual([
            where,
            name,
            expect.toSatisfy((ratio: number) => ratio >= 4.5),
          ]);
        }
    },
  );

  it.each(["light", "dark"] as const)(
    "%s: white button text on the accent reaches 4.5:1",
    (scheme) => {
      const accent = parse(tokens(scheme)["--accent"]);
      expect(contrast([255, 255, 255, 1], accent)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
