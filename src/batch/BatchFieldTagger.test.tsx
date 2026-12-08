import BatchFieldTagger from "@/batch/BatchFieldTagger";
import type { BatchReadResult } from "@/utils/exif";
import { MAX_TAG_VALUE_LENGTH } from "@/utils/fieldTags";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import en from "../../public/_locales/en.json";

const readMetadataForBatch = vi.fn<(url: string) => Promise<BatchReadResult>>();
vi.mock("@/utils/exif", () => ({
  readMetadataForBatch: (url: string) => readMetadataForBatch(url),
}));

const FIELDS_KEY = "batchFieldTagger.fields";
const CANCEL = 0;
const ADD = 1;

function lookup(key: string): string {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown>)?.[part],
      en,
    );
  return typeof value === "string" ? value : key;
}

type MessageBoxOptions = Parameters<typeof eagle.dialog.showMessageBox>[0];

function stubEagle({ response = ADD }: { response?: number } = {}) {
  const stored = { id: "1", name: "dog.png", ext: "png", tags: ["cat"] };
  const save = vi.fn(async () => true);
  let libraryChanged: (path: string) => void = () => {};
  const item = () =>
    ({
      ...stored,
      fileURL: "file:///dog.png",
      tags: [...stored.tags],
      save,
    }) as EagleItem;
  const host = {
    onLibraryChanged: (cb: (path: string) => void) => {
      libraryChanged = cb;
    },
    library: { path: "/library/dog" },
    dialog: {
      showMessageBox: vi.fn<
        (options: MessageBoxOptions) => Promise<{ response: number }>
      >(async () => ({ response })),
    },
    item: {
      countSelected: vi.fn(async () => 1),
      count: vi.fn(async () => 2),
      getSelected: vi.fn(async () => [item()]),
      get: vi.fn(async () => [{ id: "1" }]),
      getById: vi.fn(async () => item()),
    },
  };
  vi.stubGlobal("eagle", host);
  return {
    host,
    item,
    save,
    changeLibrary: () => {
      host.library.path = "/library/cat";
      libraryChanged("/library/cat");
    },
  };
}

const fieldsInput = () =>
  screen.getByLabelText(en.batch.fieldsLabel) as HTMLTextAreaElement;

function enterFields(text: string) {
  fireEvent.change(fieldsInput(), { target: { value: text } });
}

const runButton = (name: string | RegExp = /^Add tags/) =>
  screen.getByRole("button", { name });

async function renderReady(fields = "seed") {
  render(<BatchFieldTagger />);
  enterFields(fields);
  await waitFor(() => expect(runButton()).toBeEnabled());
}

function lastDialog(host: ReturnType<typeof stubEagle>["host"]) {
  return host.dialog.showMessageBox.mock.lastCall?.[0] as MessageBoxOptions;
}

const status = () => screen.getByTestId("status");

describe("BatchFieldTagger", () => {
  beforeEach(() => {
    vi.stubGlobal("i18next", { t: lookup });
    localStorage.clear();
    readMetadataForBatch.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("field names", () => {
    it("defaults to Software and Source when nothing is saved", async () => {
      stubEagle();
      render(<BatchFieldTagger />);
      expect(fieldsInput().value).toBe("Software\nSource");
      expect(fieldsInput()).toHaveAccessibleName(en.batch.fieldsLabel);
      expect(fieldsInput()).not.toHaveAttribute("aria-describedby");
      expect(
        screen.queryByRole("button", { name: en.batch.resetFields }),
      ).toBeNull();
      await waitFor(() => expect(runButton()).toBeEnabled());
    });

    it("keeps an explicitly saved empty list, explains why Run is disabled, and resets on request", async () => {
      stubEagle();
      localStorage.setItem(FIELDS_KEY, "");
      render(<BatchFieldTagger />);
      expect(fieldsInput().value).toBe("");
      await waitFor(() =>
        expect(screen.getByText(en.batch.runNeedsFields)).toBeInTheDocument(),
      );
      expect(runButton()).toBeDisabled();
      expect(runButton()).toHaveAccessibleDescription(en.batch.runNeedsFields);

      fireEvent.click(
        screen.getByRole("button", { name: en.batch.resetFields }),
      );
      expect(fieldsInput().value).toBe("Software\nSource");
      expect(localStorage.getItem(FIELDS_KEY)).toBe("Software\nSource");
      await waitFor(() => expect(runButton()).toBeEnabled());
    });

    it("labels Run with the target count", async () => {
      stubEagle();
      await renderReady("seed\n\n dog,cat \nseed");
      expect(runButton()).toHaveAccessibleName("Add tags to 1 selected items");
      expect(runButton().textContent).toBe("Add tags to 1 selected items");
      expect(screen.getByLabelText(/Selected items \(1 items\)/)).toBeChecked();

      fireEvent.click(screen.getByLabelText(/Whole library \(8 items\)/));
      expect(runButton()).toHaveAccessibleName(
        "Add tags to the whole library (8 items)",
      );
    });
  });

  describe("confirmation (eagle.dialog.showMessageBox)", () => {
    it("shows the count and the undo note, then tags and reports completion", async () => {
      const { host, save } = stubEagle();
      readMetadataForBatch.mockResolvedValue({ kind: "ok", data: { seed: 7 } });
      await renderReady("seed\nsteps");
      fireEvent.click(runButton());

      expect(await screen.findByText(/Complete — 1 items/)).toBeInTheDocument();
      expect(host.dialog.showMessageBox).toHaveBeenCalledTimes(1);
      const options = lastDialog(host);
      expect(options).toMatchObject({
        type: "question",
        title: en.manifest.app.name,
        message: "Add tags to 1 items?",
        buttons: [en.batch.cancel, "Add tags to 1 items"],
        cancelId: CANCEL,
        defaultId: ADD,
      });
      expect(options.detail).toBe(en.batch.confirmNote);
      expect(screen.queryByText("Breakdown")).not.toBeInTheDocument();

      expect(save).toHaveBeenCalledTimes(1);
      expect(status()).toHaveAttribute("data-tone", "ok");
      expect(status()).toHaveAttribute("role", "status");
      expect(screen.getByTestId("counters")).toHaveTextContent(
        "1 / 1 — updated 1, skipped 0, errors 0",
      );
      expect(screen.getByRole("progressbar")).toHaveAttribute(
        "aria-valuetext",
        "1 of 1 items",
      );
      // A field that matched nothing gets no note; its count says it.
      const unmatched = screen.getByRole("row", { name: /^steps/ });
      expect(unmatched.textContent).toBe("steps0");
    });

    it.each([
      ["selected items", /Selected items/],
      ["the whole library", /Whole library/],
    ])(
      "notes per field how many values were too long to tag (%s)",
      async (_, scope) => {
        stubEagle();
        const long = "x".repeat(MAX_TAG_VALUE_LENGTH + 1);
        readMetadataForBatch.mockResolvedValue({
          kind: "ok",
          data: { seed: 7, prompt: long, list: ["dog", long, `${long}y`] },
        });
        await renderReady("seed\nprompt\nlist\nsteps");
        fireEvent.click(screen.getByLabelText(scope));
        await waitFor(() => expect(runButton()).toBeEnabled());
        fireEvent.click(runButton());
        await screen.findByText(/Complete — 1 items/);

        const row = (name: string) =>
          screen.getByRole("cell", { name: new RegExp(`^${name}`) });
        const note = (count: number) =>
          `Skipped ${count} value(s) over ${MAX_TAG_VALUE_LENGTH} characters`;
        expect(row("seed").textContent).toBe("seed");
        expect(row("prompt").textContent).toBe(`prompt${note(1)}`);
        expect(row("list").textContent).toBe(`list${note(2)}`);
        expect(row("steps").textContent).toBe("steps");
      },
    );

    it("defaults to Cancel for a whole-library run", async () => {
      const { host } = stubEagle({ response: CANCEL });
      await renderReady();
      fireEvent.click(screen.getByLabelText(/Whole library/));
      fireEvent.click(runButton());
      await waitFor(() =>
        expect(host.dialog.showMessageBox).toHaveBeenCalled(),
      );
      expect(lastDialog(host)).toMatchObject({
        cancelId: CANCEL,
        defaultId: CANCEL,
      });
    });

    it("writes nothing when the dialog is cancelled", async () => {
      const { host, save } = stubEagle({ response: CANCEL });
      await renderReady();
      fireEvent.click(runButton());
      await waitFor(() => expect(runButton()).toBeEnabled());
      expect(host.dialog.showMessageBox).toHaveBeenCalledTimes(1);
      expect(host.item.getById).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      expect(screen.queryByTestId("status")).toBeNull();
    });

    it("does not start when the library changes while the dialog is open", async () => {
      const { host, save, changeLibrary } = stubEagle();
      let answer: (value: { response: number }) => void = () => {};
      host.dialog.showMessageBox.mockImplementation(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      );
      await renderReady();
      fireEvent.click(runButton());
      await waitFor(() =>
        expect(status()).toHaveTextContent(en.batch.statusConfirm),
      );
      expect(fieldsInput()).toBeDisabled();

      act(() => changeLibrary());
      await act(async () => answer({ response: ADD }));

      expect(status()).toHaveTextContent(en.batch.libraryChanged);
      expect(host.item.getById).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      await waitFor(() => expect(runButton()).toBeEnabled());
    });
  });

  describe("run states", () => {
    it("swaps Run for Stop, moves focus to Stop, and reports the stop", async () => {
      stubEagle();
      let finishRead: (result: BatchReadResult) => void = () => {};
      readMetadataForBatch.mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRead = resolve;
          }),
      );
      await renderReady();
      fireEvent.click(runButton());

      const stop = await screen.findByRole("button", { name: en.batch.stop });
      await waitFor(() => expect(stop).toHaveFocus());
      expect(status()).toHaveTextContent("0 / 1");
      expect(screen.queryByRole("button", { name: /^Add tags/ })).toBeNull();
      expect(fieldsInput()).toBeDisabled();

      fireEvent.click(stop);
      expect(stop).toBeDisabled();
      expect(status()).toHaveTextContent(en.batch.stopping);
      expect(screen.getByRole("progressbar")).not.toHaveAttribute(
        "aria-valuenow",
      );

      expect(await screen.findByText("Stopped at 0 / 1.")).toBeInTheDocument();
      expect(status()).toHaveAttribute("data-tone", "neutral");
      finishRead({ kind: "ok", data: { seed: 1 } });
      await waitFor(() => expect(runButton()).toBeEnabled());
    });

    it("shows a warning status when items fail", async () => {
      stubEagle();
      readMetadataForBatch.mockResolvedValue({ kind: "error", message: "bad" });
      await renderReady();
      fireEvent.click(runButton());
      expect(
        await screen.findByText("Complete (1 errors)"),
      ).toBeInTheDocument();
      expect(status()).toHaveAttribute("data-tone", "warn");
      expect(screen.getByText(/dog\.png — bad/)).toBeInTheDocument();
    });

    it("announces a listing failure as an alert", async () => {
      const { host } = stubEagle();
      host.item.getSelected.mockRejectedValue(new Error("boom"));
      await renderReady();
      fireEvent.click(runButton());
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(`${en.batch.enumerationFailed} boom`);
      expect(alert).toHaveAttribute("data-tone", "danger");
      expect(host.dialog.showMessageBox).not.toHaveBeenCalled();
    });

    it("warns when the target has no supported images", async () => {
      const { host } = stubEagle();
      host.item.getSelected.mockResolvedValue([]);
      await renderReady();
      fireEvent.click(runButton());
      expect(await screen.findByText(en.batch.noTargets)).toBeInTheDocument();
      expect(status()).toHaveAttribute("data-tone", "warn");
      expect(host.dialog.showMessageBox).not.toHaveBeenCalled();
    });

    it("does not bind ids listed from the old library when the change notice arrives late", async () => {
      const { host, item, save } = stubEagle();
      let resolveSelection: (items: EagleItem[]) => void = () => {};
      host.item.getSelected.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSelection = resolve;
          }),
      );
      await renderReady();
      fireEvent.click(runButton());
      await screen.findByRole("button", { name: en.batch.stop });
      expect(status()).toHaveTextContent(en.batch.statusEnumerating);

      // Eagle switched libraries but has not delivered onLibraryChanged yet.
      host.library.path = "/library/cat";
      await act(async () => resolveSelection([item()]));

      expect(
        await screen.findByText(en.batch.libraryChanged),
      ).toBeInTheDocument();
      expect(host.dialog.showMessageBox).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe("keyboard and window focus", () => {
    it("recounts targets when the window regains focus while idle", async () => {
      const { host } = stubEagle();
      await renderReady();
      host.item.countSelected.mockResolvedValue(5);
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      expect(
        await screen.findByLabelText(/Selected items \(5 items\)/),
      ).toBeInTheDocument();
    });

    it("returns focus to Run after the dialog is cancelled, even while a recount is pending", async () => {
      const { host } = stubEagle({ response: CANCEL });
      await renderReady();
      const run = runButton();
      run.focus();
      host.item.countSelected.mockImplementation(() => new Promise(() => {}));
      fireEvent.click(run);
      await waitFor(() =>
        expect(host.dialog.showMessageBox).toHaveBeenCalledTimes(1),
      );
      await waitFor(() => expect(runButton()).toHaveFocus());
      expect(runButton()).toBeEnabled();
    });
  });

  describe("advisory counts", () => {
    it("keeps scopes independent when one count fails and still lets Run enumerate", async () => {
      const { host } = stubEagle({ response: CANCEL });
      host.item.count.mockRejectedValue(new Error("count failed"));
      await renderReady();
      expect(screen.getByLabelText(/Selected items \(1 items\)/)).toBeChecked();
      const library = screen.getByLabelText(
        new RegExp(`Whole library \\(${en.batch.countUnknown}\\)`),
      );

      fireEvent.click(library);
      expect(runButton(en.batch.run)).toBeEnabled();
      expect(runButton(en.batch.run)).toHaveAccessibleDescription(
        en.batch.runCountUnknown,
      );
      fireEvent.click(runButton(en.batch.run));
      await waitFor(() =>
        expect(host.dialog.showMessageBox).toHaveBeenCalledTimes(1),
      );
      expect(host.item.get).toHaveBeenCalled();
    });

    it("ignores a stale count that resolves after a newer one", async () => {
      const { host } = stubEagle();
      let resolveFirst: (n: number) => void = () => {};
      host.item.countSelected.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      );
      render(<BatchFieldTagger />);
      enterFields("seed");
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      await waitFor(() => expect(runButton()).toBeEnabled());
      await act(async () => resolveFirst(0));
      expect(screen.getByLabelText(/Selected items \(1 items\)/)).toBeChecked();
      expect(runButton()).toBeEnabled();
    });

    it("blocks Run only on a confirmed zero", async () => {
      const { host } = stubEagle();
      host.item.countSelected.mockResolvedValue(0);
      render(<BatchFieldTagger />);
      enterFields("seed");
      await waitFor(() =>
        expect(screen.getByText(en.batch.runNoItems)).toBeInTheDocument(),
      );
      expect(runButton()).toBeDisabled();
    });
  });

  describe("results layout", () => {
    it("keeps focus on Run (in the fixed footer) when a run started there ends with errors", async () => {
      stubEagle();
      vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(
        () => {},
      );
      readMetadataForBatch.mockResolvedValue({ kind: "error", message: "bad" });
      await renderReady();
      runButton().focus();
      fireEvent.click(runButton());
      await screen.findByText("Complete (1 errors)");

      await waitFor(() => expect(runButton()).toHaveFocus());
      vi.restoreAllMocks();
    });

    it("scrolls the error list into view on completion and the Errors tile jumps to it", async () => {
      stubEagle();
      const scrollIntoView = vi
        .spyOn(Element.prototype, "scrollIntoView")
        .mockImplementation(() => {});
      readMetadataForBatch.mockResolvedValue({ kind: "error", message: "bad" });
      await renderReady();
      fireEvent.click(runButton());
      await screen.findByText("Complete (1 errors)");
      const errors = screen.getByRole("region", { name: en.batch.errorList });
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(errors);

      fireEvent.click(screen.getByRole("button", { name: "Show 1 errors" }));
      expect(errors).toHaveFocus();
      scrollIntoView.mockRestore();
    });

    it("fades the bottom edge only while more content is below", async () => {
      stubEagle();
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
        500,
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        200,
      );
      render(<BatchFieldTagger />);
      expect(screen.getByTestId("more-below")).toBeInTheDocument();
      const area = screen.getByTestId("more-below")
        .previousElementSibling as HTMLElement;
      area.scrollTop = 300;
      fireEvent.scroll(area);
      expect(screen.queryByTestId("more-below")).toBeNull();
      vi.restoreAllMocks();
      await waitFor(() => expect(runButton()).toBeEnabled());
    });
  });
});
