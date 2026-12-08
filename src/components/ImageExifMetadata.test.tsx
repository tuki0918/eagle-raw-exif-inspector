import ImageExifMetadata from "@/components/ImageExifMetadata";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};

const clipboardWriteText = vi.fn();

Object.defineProperty(window, "localStorage", {
  value: localStorageMock,
  writable: true,
});

Object.defineProperty(navigator, "clipboard", {
  value: { writeText: clipboardWriteText },
  configurable: true,
});

describe("ImageExifMetadata", () => {
  beforeAll(() => {
    vi.stubGlobal("i18next", { t: (key: string) => key });
  });

  beforeEach(() => {
    localStorageMock.getItem.mockReset();
    localStorageMock.getItem.mockReturnValue(null);
    localStorageMock.setItem.mockReset();
    clipboardWriteText.mockReset();
    clipboardWriteText.mockResolvedValue(undefined);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("renders metadata items correctly", () => {
    const item = {
      __STRING__: "ABC",
      __NUMBER__: 123,
      __BOOLEAN__: true,
      //   __DATE__: ...,
      __ARRAY__: [1, 2, 3],
      __OBJECT__: {
        one: 1,
        two: 2,
      },
      __NULL__: null,
      _UNDEFINED_: undefined,
    };
    render(<ImageExifMetadata item={item} />);
    expect(screen.getByText("__STRING__")).toBeInTheDocument();
    expect(screen.getByText("ABC")).toBeInTheDocument();
    expect(screen.getByText("__NUMBER__")).toBeInTheDocument();
    expect(screen.getByText("123")).toBeInTheDocument();
    expect(screen.getByText("__BOOLEAN__")).toBeInTheDocument();
    expect(screen.getByText("true")).toBeInTheDocument();
    // expect(screen.getByText("__DATE__")).toBeInTheDocument();
    // expect(screen.getByText("...")).toBeInTheDocument();
    expect(screen.getByText("__ARRAY__")).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "PRE" &&
          element.textContent === JSON.stringify([1, 2, 3], null, 2),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("__OBJECT__")).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "PRE" &&
          element.textContent === JSON.stringify({ one: 1, two: 2 }, null, 2),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("__NULL__")).toBeInTheDocument();
    expect(screen.getByText("null")).toBeInTheDocument();
    expect(screen.getByText("_UNDEFINED_")).toBeInTheDocument();
    expect(screen.getByText("undefined")).toBeInTheDocument();
  });

  it("renders not found message when item is null", () => {
    render(<ImageExifMetadata item={null} />);
    expect(screen.getByText("message.notFound")).toBeInTheDocument();
  });

  it("separates visible and hidden fields into counted tabs", async () => {
    localStorageMock.getItem.mockImplementation((key: string) =>
      key === "exif-field-preferences"
        ? JSON.stringify({ favorites: [], hidden: ["HiddenField"] })
        : null,
    );

    render(
      <ImageExifMetadata
        item={{ VisibleField: "visible", HiddenField: "hidden" }}
      />,
    );

    const visibleTab = await screen.findByRole("tab", {
      name: "message.visibleFields (1)",
    });
    const hiddenTab = screen.getByRole("tab", {
      name: "message.hiddenFields (1)",
    });

    expect(visibleTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("VisibleField")).toBeInTheDocument();
    expect(screen.queryByText("HiddenField")).not.toBeInTheDocument();

    fireEvent.click(hiddenTab);

    expect(hiddenTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("HiddenField")).toBeInTheDocument();
    expect(screen.queryByText("VisibleField")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "message.showField" }));

    expect(
      await screen.findByRole("tab", { name: "message.visibleFields (2)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "message.hiddenFields (0)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("message.noHiddenFields")).toBeInTheDocument();
  });

  it("copies only the field value by default", async () => {
    render(<ImageExifMetadata item={{ Model: "XYZ" }} />);

    fireEvent.click(
      screen.getByRole("button", { name: "message.copyFieldValue: Model" }),
    );

    await waitFor(() => expect(clipboardWriteText).toHaveBeenCalledWith("XYZ"));
  });

  it("includes the field name when the copy setting is enabled", async () => {
    localStorageMock.getItem.mockImplementation((key: string) =>
      key === "exif-display-settings"
        ? JSON.stringify({
            version: 1,
            settings: { includeFieldNameInCopy: true },
          })
        : null,
    );

    render(<ImageExifMetadata item={{ Model: "XYZ" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "message.copyFieldValue: Model" }),
    );

    await waitFor(() =>
      expect(clipboardWriteText).toHaveBeenCalledWith("Model: XYZ"),
    );
  });

  it("shows display settings in the content area and persists changes", () => {
    render(<ImageExifMetadata item={{ Model: "XYZ" }} />);

    fireEvent.click(
      screen.getByRole("tab", { name: "message.displaySettings" }),
    );
    expect(screen.queryByText("XYZ")).not.toBeInTheDocument();
    const includeNameSwitch = screen.getByRole("switch", {
      name: "message.includeFieldNameInCopy",
    });

    expect(
      screen.getByRole("switch", { name: "message.autoFormatJson" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "message.collapseLongValues" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "message.favoritesFirst" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "message.showFullFieldPaths" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(includeNameSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(includeNameSwitch);
    expect(includeNameSwitch).toHaveAttribute("aria-checked", "true");
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      "exif-display-settings",
      expect.stringContaining('"includeFieldNameInCopy":true'),
    );
  });

  it("uses the full path for nested fields when enabled", () => {
    localStorageMock.getItem.mockImplementation((key: string) =>
      key === "exif-display-settings"
        ? JSON.stringify({
            version: 1,
            settings: { showFullFieldPaths: true },
          })
        : null,
    );

    render(<ImageExifMetadata item={{ Parameters: { seed: 123 } }} />);
    fireEvent.click(screen.getByRole("button", { name: "message.expandJson" }));

    expect(screen.getByText("Parameters.seed")).toBeInTheDocument();
  });

  it("keeps the source field order when favorites-first is disabled", () => {
    localStorageMock.getItem.mockImplementation((key: string) => {
      if (key === "exif-field-preferences") {
        return JSON.stringify({ favorites: ["Second"], hidden: [] });
      }
      if (key === "exif-display-settings") {
        return JSON.stringify({
          version: 1,
          settings: { favoritesFirst: false },
        });
      }
      return null;
    });

    render(<ImageExifMetadata item={{ First: 1, Second: 2 }} />);
    const firstField = screen.getByText("First");
    const secondField = screen.getByText("Second");

    expect(
      firstField.compareDocumentPosition(secondField) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps JSON compact when automatic formatting is disabled", () => {
    localStorageMock.getItem.mockImplementation((key: string) =>
      key === "exif-display-settings"
        ? JSON.stringify({
            version: 1,
            settings: { autoFormatJson: false },
          })
        : null,
    );

    render(<ImageExifMetadata item={{ Parameters: { seed: 123 } }} />);

    expect(screen.getByText('{"seed":123}')).toBeInTheDocument();
  });
  describe("NovelAI prompt panel", () => {
    const comment = {
      prompt: "ignored",
      v4_prompt: {
        caption: {
          base_caption: "dog, cat, halftone background",
          char_captions: [
            { char_caption: "dog", centers: [{ x: 0.5, y: 0.5 }] },
            { char_caption: "cat", centers: [{ x: 0.3, y: 0.5 }] },
          ],
        },
      },
      v4_negative_prompt: {
        caption: {
          base_caption: "lowres, bad quality",
          char_captions: [{ char_caption: "neg char", centers: [] }],
        },
      },
    };
    const novelaiItem = { Software: "NovelAI", Comment: comment };
    const panelName = "NovelAI";

    const enablePanel = () =>
      localStorageMock.getItem.mockImplementation((key: string) =>
        key === "exif-display-settings"
          ? JSON.stringify({
              version: 1,
              settings: { novelaiPromptPanel: true },
            })
          : null,
      );

    it("is disabled by default", () => {
      render(<ImageExifMetadata item={novelaiItem} />);
      expect(
        screen.queryByRole("region", { name: panelName }),
      ).not.toBeInTheDocument();
    });

    it("shows base_caption and char_captions above the fields and keeps Comment", () => {
      enablePanel();
      render(<ImageExifMetadata item={novelaiItem} />);

      const panel = screen.getByRole("region", { name: panelName });
      const panelScope = within(panel);
      expect(
        panelScope.getByText("dog, cat, halftone background"),
      ).toBeInTheDocument();
      expect(panelScope.getByText("cat")).toBeInTheDocument();
      expect(panelScope.queryByText(/0\.3/)).not.toBeInTheDocument();
      expect(panelScope.queryByText("centers")).not.toBeInTheDocument();
      expect(panelScope.queryByText("char_caption")).not.toBeInTheDocument();

      const commentLabel = screen.getByText("Comment");
      expect(
        panel.compareDocumentPosition(commentLabel) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByText(/"prompt": "ignored"/)).toBeInTheDocument();
    });

    it("copies each value individually", async () => {
      enablePanel();
      render(<ImageExifMetadata item={novelaiItem} />);
      const panel = within(screen.getByRole("region", { name: panelName }));

      const charButtons = panel.getAllByRole("button", {
        name: "message.copyFieldValue: char_caption",
      });
      fireEvent.click(charButtons[1]);
      await waitFor(() =>
        expect(clipboardWriteText).toHaveBeenCalledWith("cat"),
      );

      fireEvent.click(
        panel.getByRole("button", {
          name: "message.copyFieldValue: base_caption",
        }),
      );
      await waitFor(() =>
        expect(clipboardWriteText).toHaveBeenCalledWith(
          "dog, cat, halftone background",
        ),
      );
    });

    it("switches each section between prompt and negative prompt", () => {
      enablePanel();
      render(<ImageExifMetadata item={novelaiItem} />);
      const panel = within(screen.getByRole("region", { name: panelName }));

      fireEvent.click(
        panel.getByRole("button", {
          name: "Prompt: NEGATIVE",
        }),
      );
      expect(panel.getByText("lowres, bad quality")).toBeInTheDocument();
      expect(
        panel.queryByText("dog, cat, halftone background"),
      ).not.toBeInTheDocument();
      // char_captions keeps its own selection
      expect(panel.getByText("dog")).toBeInTheDocument();
      expect(panel.queryByText("neg char")).not.toBeInTheDocument();

      fireEvent.click(
        panel.getByRole("button", {
          name: "Characters: NEGATIVE",
        }),
      );
      expect(panel.getByText("neg char")).toBeInTheDocument();
      expect(panel.queryByText("dog")).not.toBeInTheDocument();

      fireEvent.click(
        panel.getByRole("button", {
          name: "Prompt: BASE",
        }),
      );
      expect(
        panel.getByText("dog, cat, halftone background"),
      ).toBeInTheDocument();
    });

    it("clears the copied state when switching to NEGATIVE", async () => {
      enablePanel();
      render(<ImageExifMetadata item={novelaiItem} />);
      const panel = within(screen.getByRole("region", { name: panelName }));

      fireEvent.click(
        panel.getByRole("button", {
          name: "message.copyFieldValue: base_caption",
        }),
      );
      await waitFor(() =>
        expect(
          panel.getByRole("button", { name: "message.copied" }),
        ).toBeInTheDocument(),
      );

      fireEvent.click(panel.getByRole("button", { name: "Prompt: NEGATIVE" }));
      expect(
        panel.queryByRole("button", { name: "message.copied" }),
      ).not.toBeInTheDocument();
      expect(
        panel.getByRole("button", {
          name: "message.copyFieldValue: base_caption",
        }),
      ).toBeInTheDocument();
    });

    it("shows placeholders for valid V4 data with no captions", () => {
      enablePanel();
      render(
        <ImageExifMetadata
          item={{
            Software: "NovelAI",
            Comment: { v4_prompt: { caption: { char_captions: [] } } },
          }}
        />,
      );
      const panel = within(screen.getByRole("region", { name: panelName }));
      expect(panel.getAllByText("—")).toHaveLength(2);
    });

    it("ignores malformed caption entries but keeps empty captions", () => {
      enablePanel();
      render(
        <ImageExifMetadata
          item={{
            Software: "NovelAI",
            Comment: {
              v4_prompt: {
                caption: {
                  base_caption: 123,
                  char_captions: [
                    { char_caption: "dog" },
                    { char_caption: 42 },
                    "not an object",
                    null,
                    { char_caption: "" },
                  ],
                },
              },
              v4_negative_prompt: "invalid",
            },
          }}
        />,
      );
      const panel = within(screen.getByRole("region", { name: panelName }));
      expect(panel.getByText("—")).toBeInTheDocument();
      expect(panel.getByText("2")).toBeInTheDocument();
      expect(panel.getByText("dog")).toBeInTheDocument();
      expect(panel.queryByText("42")).not.toBeInTheDocument();
    });

    it("hides the panel for invalid JSON or missing V4 captions", () => {
      enablePanel();
      const { unmount } = render(
        <ImageExifMetadata item={{ Software: "NovelAI", Comment: "{bad" }} />,
      );
      expect(
        screen.queryByRole("region", { name: panelName }),
      ).not.toBeInTheDocument();
      unmount();

      render(
        <ImageExifMetadata
          item={{ Software: "NovelAI", Comment: { prompt: "x" } }}
        />,
      );
      expect(
        screen.queryByRole("region", { name: panelName }),
      ).not.toBeInTheDocument();
    });

    it("parses Comment given as a JSON string", () => {
      enablePanel();
      render(
        <ImageExifMetadata
          item={{ Software: "NovelAI", Comment: JSON.stringify(comment) }}
        />,
      );
      expect(
        screen.getByRole("region", { name: panelName }),
      ).toBeInTheDocument();
    });

    it("does not apply to other software", () => {
      enablePanel();
      render(
        <ImageExifMetadata item={{ Software: "Other", Comment: comment }} />,
      );
      expect(
        screen.queryByRole("region", { name: panelName }),
      ).not.toBeInTheDocument();
    });
  });
});
