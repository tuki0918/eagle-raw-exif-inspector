import { useBatchHost } from "@/batch/theme";
import { act, renderHook } from "@testing-library/react";

describe("useBatchHost", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("style");
    document.documentElement.lang = "";
  });

  it("paints the whole document in the Eagle theme and sets its language", () => {
    let create: () => void = () => {};
    let themeChanged: (theme: string) => void = () => {};
    vi.stubGlobal("eagle", {
      app: { theme: "DARK", locale: "ja_JP", isDarkColors: () => true },
      onPluginCreate: (cb: () => void) => {
        create = cb;
      },
      onThemeChanged: (cb: (theme: string) => void) => {
        themeChanged = cb;
      },
    });
    const { result } = renderHook(() => useBatchHost());
    expect(result.current).toBeNull();

    act(() => create());
    const root = document.documentElement;
    expect(result.current).toBe("DARK");
    expect(root.lang).toBe("ja-JP");
    expect(root.style.colorScheme).toBe("dark");
    expect(root.style.backgroundColor).toBe("rgb(31, 32, 35)");

    act(() => themeChanged("LIGHTGRAY"));
    expect(root.style.colorScheme).toBe("light");
    expect(root.style.backgroundColor).toBe("rgb(222, 223, 224)");
  });
});
