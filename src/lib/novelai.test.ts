import { extractNovelAIMetadata } from "@/lib/novelai";

describe("extractNovelAIMetadata", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("settles with null when reading pixels throws inside the image load callback", async () => {
    class LoadingImage {
      width = 1;
      height = 1;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal("Image", LoadingImage);
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag !== "canvas") return createElement(tag);
      return {
        getContext: () => ({
          drawImage: () => {},
          getImageData: () => {
            throw new DOMException("tainted canvas", "SecurityError");
          },
        }),
      } as unknown as HTMLCanvasElement;
    });

    await expect(extractNovelAIMetadata("dog.png")).resolves.toBeNull();
  }, 1000);
});
