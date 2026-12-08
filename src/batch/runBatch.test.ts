import {
  type BatchProgress,
  ERROR_DETAIL_LIMIT,
  type ItemApi,
  enumerateTargets,
  runBatch,
} from "@/batch/runBatch";
import type { BatchReadResult } from "@/utils/exif";

type Stored = {
  id: string;
  name: string;
  ext: string;
  tags: string[];
  isDeleted?: boolean;
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A tiny in-memory Eagle: getById returns a fresh object each call, save persists its tags. */
function fakeLibrary(items: Stored[]) {
  const store = new Map(
    items.map((item) => [item.id, { ...item, tags: [...item.tags] }]),
  );
  const saves: string[] = [];
  let saveResult: () => Promise<boolean> = async () => true;
  const api = {
    getById: vi.fn(async (id: string): Promise<EagleItem | undefined> => {
      const stored = store.get(id);
      if (!stored) return undefined;
      const item: EagleItem = {
        ...stored,
        fileURL: `file:///${stored.name}`,
        tags: [...stored.tags],
        save: async () => {
          saves.push(id);
          const ok = await saveResult();
          if (ok)
            store.set(id, {
              ...stored,
              ...store.get(id),
              tags: [...item.tags],
            });
          return ok;
        },
      };
      return item;
    }),
  };
  const update = (id: string, patch: Partial<Stored>) => {
    const stored = store.get(id);
    if (stored) store.set(id, { ...stored, ...patch });
  };
  return {
    api,
    store,
    saves,
    update,
    setSaveResult: (fn: () => Promise<boolean>) => {
      saveResult = fn;
    },
  };
}

const ok = (data: Record<string, unknown>): BatchReadResult => ({
  kind: "ok",
  data,
});

function run(
  lib: ReturnType<typeof fakeLibrary>,
  readMetadata: (url: string) => Promise<BatchReadResult>,
  options: Partial<Parameters<typeof runBatch>[0]> = {},
) {
  const controller = new AbortController();
  const promise = runBatch({
    ids: [...lib.store.keys()],
    names: ["seed", "sampler"],
    api: lib.api,
    readMetadata,
    signal: controller.signal,
    ...options,
  });
  return { controller, promise };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("runBatch", () => {
  it("adds tags, keeps existing ones and skips items with no match without saving", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: ["cat"] },
      { id: "2", name: "bird.png", ext: "png", tags: [] },
    ]);
    const { promise } = run(lib, async (url) =>
      url.includes("dog") ? ok({ seed: 1, sampler: "fish" }) : ok({ other: 1 }),
    );
    const { progress, outcome } = await promise;

    expect(outcome).toBe("completed");
    expect(lib.store.get("1")?.tags).toEqual(["cat", "seed:1", "sampler:fish"]);
    expect(lib.saves).toEqual(["1"]);
    expect(progress).toMatchObject({
      total: 2,
      processed: 2,
      updated: 1,
      skipped: 1,
      errors: 0,
      fieldMatches: { seed: 1, sampler: 1 },
      fieldTooLong: { seed: 0, sampler: 0 },
    });
    // No-match items do not pay for the second lookup.
    expect(lib.api.getById).toHaveBeenCalledTimes(3);
  });

  it("adds only new tags and counts over-limit values per field on a saved item", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: ["seed:1"] },
    ]);
    const { promise } = run(lib, async () =>
      ok({ seed: 1, sampler: ["fish", "x".repeat(101)] }),
    );
    const { progress } = await promise;
    expect(progress.updated).toBe(1);
    expect(lib.store.get("1")?.tags).toEqual(["seed:1", "sampler:fish"]);
    expect(progress.fieldTooLong).toEqual({ seed: 0, sampler: 1 });
  });

  it("skips an item whose values are all present or too long without saving", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: ["seed:1"] },
    ]);
    const { promise } = run(lib, async () =>
      ok({ seed: 1, sampler: "y".repeat(101) }),
    );
    const { progress } = await promise;
    expect(lib.saves).toEqual([]);
    expect(progress.skipped).toBe(1);
    expect(progress.fieldTooLong).toEqual({ seed: 0, sampler: 1 });
  });

  it("merges into tags added while the read was pending", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [] },
    ]);
    const read = deferred<BatchReadResult>();
    const { promise } = run(lib, () => read.promise);
    await flush();
    lib.update("1", { tags: ["cat"] });
    read.resolve(ok({ seed: 1 }));
    await promise;
    expect(lib.store.get("1")?.tags).toEqual(["cat", "seed:1"]);
  });

  it("skips items that are missing or trashed", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [], isDeleted: true },
      { id: "2", name: "cat.png", ext: "png", tags: [] },
    ]);
    const read = deferred<BatchReadResult>();
    const { promise } = run(lib, () => read.promise, {
      ids: ["missing", "1", "2"],
    });
    await flush();
    lib.update("2", { isDeleted: true });
    read.resolve(ok({ seed: 1 }));
    const { progress } = await promise;
    expect(lib.saves).toEqual([]);
    expect(progress.skipped).toBe(3);
  });

  it("treats read errors, lookup rejections, timeouts and failed saves as errors and continues", async () => {
    vi.useFakeTimers();
    try {
      const lib = fakeLibrary([
        { id: "1", name: "broken.png", ext: "png", tags: [] },
        { id: "2", name: "slow.png", ext: "png", tags: [] },
        { id: "3", name: "nosave.png", ext: "png", tags: [] },
        { id: "4", name: "dog.png", ext: "png", tags: [] },
      ]);
      lib.api.getById.mockRejectedValueOnce(new Error("lookup failed"));
      lib.setSaveResult(async () => true);
      const reads: Record<string, () => Promise<BatchReadResult>> = {
        broken: async () => ({
          kind: "error",
          message: "Invalid image format",
        }),
        slow: () => new Promise(() => {}),
        nosave: async () => {
          lib.setSaveResult(async () => false);
          return ok({ seed: 3 });
        },
        dog: async () => {
          lib.setSaveResult(async () => true);
          return ok({ seed: 4 });
        },
      };
      const { promise } = run(
        lib,
        (url) => reads[url.replace("file:///", "").replace(".png", "")](),
        { ids: ["0", "1", "2", "3", "4"], timeoutMs: 1000 },
      );
      await vi.advanceTimersByTimeAsync(1000);
      const { progress } = await promise;

      expect(progress.errors).toBe(4);
      expect(progress.updated).toBe(1);
      expect(progress.processed).toBe(5);
      expect(progress.errorDetails.map((e) => e.message)).toEqual([
        "lookup failed",
        "Invalid image format",
        "Timed out after 1s",
        "Eagle did not save the tags",
      ]);
      expect(lib.store.get("4")?.tags).toEqual(["seed:4"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("records field counts but writes nothing when the save fails or rejects", async () => {
    for (const failure of ["false", "reject"] as const) {
      const lib = fakeLibrary([
        { id: "1", name: "dog.png", ext: "png", tags: ["seed:1"] },
      ]);
      lib.setSaveResult(async () => {
        if (failure === "reject") throw new Error("disk full");
        return false;
      });
      const { promise } = run(lib, async () =>
        ok({ seed: 1, sampler: ["fish", "x".repeat(101)] }),
      );
      const { progress } = await promise;
      expect(progress).toMatchObject({
        processed: 1,
        updated: 0,
        skipped: 0,
        errors: 1,
        fieldMatches: { seed: 1, sampler: 1 },
        fieldTooLong: { seed: 0, sampler: 1 },
      });
      expect(lib.store.get("1")?.tags).toEqual(["seed:1"]);
    }
  });

  it.each(["stopped", "libraryChanged"] as const)(
    "sums over-limit values over completed items only (%s)",
    async (reason) => {
      const lib = fakeLibrary(
        ["1", "2", "3"].map((id) => ({
          id,
          name: `dog${id}.png`,
          ext: "png",
          tags: [],
        })),
      );
      const held = deferred<boolean>();
      const realGetById = lib.api.getById.getMockImplementation();
      let thirdLookups = 0;
      lib.api.getById.mockImplementation(async (id) => {
        // Hold item 3 at its pre-save lookup, after its values were extracted.
        if (id === "3" && ++thirdLookups === 2) await held.promise;
        return realGetById?.(id);
      });
      const { controller, promise } = run(lib, async () =>
        ok({ seed: 1, sampler: "x".repeat(101) }),
      );
      await flush();
      controller.abort(reason);
      held.resolve(true);
      const { progress, outcome } = await promise;
      expect(outcome).toBe(reason);
      expect(progress.processed).toBe(2);
      expect(progress.fieldTooLong).toEqual({ seed: 0, sampler: 2 });
    },
  );

  it("loads items strictly one at a time for a large id list", async () => {
    const count = 2000;
    const lib = fakeLibrary(
      Array.from({ length: count }, (_, i) => ({
        id: String(i),
        name: `cat${i}.png`,
        ext: "png",
        tags: [],
      })),
    );
    const realGetById = lib.api.getById.getMockImplementation();
    let inFlight = 0;
    let maxInFlight = 0;
    lib.api.getById.mockImplementation(async (id) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight--;
      return realGetById?.(id);
    });
    const { promise } = run(lib, async () => ok({ other: 1 }));
    const { progress } = await promise;
    expect(progress.processed).toBe(count);
    expect(maxInFlight).toBe(1);
    expect(lib.api.getById).toHaveBeenCalledTimes(count);
  });

  it("caps error details but keeps the exact count", async () => {
    const lib = fakeLibrary(
      Array.from({ length: ERROR_DETAIL_LIMIT + 5 }, (_, i) => ({
        id: String(i),
        name: `dog${i}.png`,
        ext: "png",
        tags: [],
      })),
    );
    const { promise } = run(lib, async () => ({
      kind: "error",
      message: "bad",
    }));
    const { progress } = await promise;
    expect(progress.errors).toBe(ERROR_DETAIL_LIMIT + 5);
    expect(progress.errorDetails).toHaveLength(ERROR_DETAIL_LIMIT);
  });

  it("Stop during a held read discards the late result and does not count the item", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [] },
      { id: "2", name: "cat.png", ext: "png", tags: [] },
    ]);
    const read = deferred<BatchReadResult>();
    const { controller, promise } = run(lib, () => read.promise);
    await flush();
    controller.abort("stopped");
    const { progress, outcome } = await promise;
    read.resolve(ok({ seed: 1 }));
    await flush();
    expect(outcome).toBe("stopped");
    expect(progress.processed).toBe(0);
    expect(progress.skipped).toBe(0);
    expect(lib.saves).toEqual([]);
  });

  it("Stop or a library switch during the pre-save lookup prevents the save", async () => {
    for (const trigger of ["stop", "library"] as const) {
      const lib = fakeLibrary([
        { id: "1", name: "dog.png", ext: "png", tags: [] },
      ]);
      const realGetById = lib.api.getById.getMockImplementation();
      const held = deferred<void>();
      let calls = 0;
      lib.api.getById.mockImplementation(async (id) => {
        calls++;
        if (calls === 2) await held.promise;
        return realGetById?.(id);
      });
      let sameLibrary = true;
      const { controller, promise } = run(lib, async () => ok({ seed: 1 }), {
        isSameLibrary: () => sameLibrary,
      });
      await flush();
      if (trigger === "stop") controller.abort("stopped");
      else sameLibrary = false;
      held.resolve();
      const { progress, outcome } = await promise;
      expect(lib.saves).toEqual([]);
      expect(progress.processed).toBe(0);
      expect(outcome).toBe(trigger === "stop" ? "stopped" : "libraryChanged");
    }
  });

  it("Stop during a held save lets it settle and counts the item once", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [] },
      { id: "2", name: "cat.png", ext: "png", tags: [] },
    ]);
    const save = deferred<boolean>();
    lib.setSaveResult(() => save.promise);
    const updates: BatchProgress[] = [];
    const { controller, promise } = run(lib, async () => ok({ seed: 1 }), {
      onProgress: (p) => updates.push(p),
    });
    await flush();
    expect(lib.saves).toEqual(["1"]);
    controller.abort("stopped");
    save.resolve(true);
    const { progress, outcome } = await promise;
    expect(outcome).toBe("stopped");
    expect(progress).toMatchObject({ processed: 1, updated: 1, total: 2 });
    expect(lib.saves).toEqual(["1"]);
    expect(updates.at(-1)?.processed).toBe(1);
  });

  it("reports Stop that arrives during the final in-flight save", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [] },
    ]);
    const save = deferred<boolean>();
    lib.setSaveResult(() => save.promise);
    const { controller, promise } = run(lib, async () => ok({ seed: 1 }));
    await flush();
    controller.abort("stopped");
    save.resolve(true);
    const { progress, outcome } = await promise;
    expect(progress).toMatchObject({ processed: 1, updated: 1 });
    expect(outcome).toBe("stopped");
  });

  it("stops with libraryChanged when the signal says so", async () => {
    const lib = fakeLibrary([
      { id: "1", name: "dog.png", ext: "png", tags: [] },
    ]);
    const read = deferred<BatchReadResult>();
    const { controller, promise } = run(lib, () => read.promise);
    await flush();
    controller.abort("libraryChanged");
    expect((await promise).outcome).toBe("libraryChanged");
  });
});

describe("enumerateTargets", () => {
  const api = (overrides: Partial<ItemApi>): ItemApi => ({
    get: vi.fn(async () => []),
    getById: vi.fn(async () => undefined),
    getSelected: vi.fn(async () => []),
    ...overrides,
  });

  it("uses the current selection, filtering deleted and unsupported items", async () => {
    const item = (id: string, ext: string, isDeleted = false) =>
      ({ id, ext, isDeleted }) as EagleItem;
    const ids = await enumerateTargets(
      api({
        getSelected: vi.fn(async () => [
          item("1", "PNG"),
          item("2", "gif"),
          item("3", "jpg", true),
          item("4", "webp"),
        ]),
      }),
      "selected",
      new AbortController().signal,
    );
    expect(ids).toEqual(["1", "4"]);
  });

  it("lists the library by extension with an id projection and dedupes", async () => {
    const get = vi.fn(async ({ ext }: { ext?: string; fields?: string[] }) =>
      ext === "jpg"
        ? Array.from({ length: 10_000 }, (_, i) => ({ id: `j${i}` }))
        : ext === "png"
          ? [{ id: "p1" }, { id: "j0" }, { id: "p2", isDeleted: true }]
          : [],
    );
    const ids = await enumerateTargets(
      api({ get }),
      "library",
      new AbortController().signal,
    );
    expect(ids).toHaveLength(10_001);
    expect(get).toHaveBeenCalledTimes(4);
    for (const [options] of get.mock.calls) {
      expect(options.fields).toEqual(["id", "isDeleted"]);
    }
  });

  it("stops between extension requests", async () => {
    const controller = new AbortController();
    const first = deferred<Partial<EagleItem>[]>();
    const get = vi.fn((): Promise<Partial<EagleItem>[]> => first.promise);
    const promise = enumerateTargets(
      api({ get }),
      "library",
      controller.signal,
    );
    controller.abort("stopped");
    await expect(promise).rejects.toBe("stopped");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("rejects with libraryChanged when the library switches while the selection is loading", async () => {
    const selection = deferred<EagleItem[]>();
    let path = "/library/dog";
    const promise = enumerateTargets(
      api({ getSelected: vi.fn(() => selection.promise) }),
      "selected",
      new AbortController().signal,
      () => path === "/library/dog",
    );
    path = "/library/cat";
    selection.resolve([{ id: "1", ext: "png" } as EagleItem]);
    await expect(promise).rejects.toBe("libraryChanged");
  });

  it("propagates enumeration failures", async () => {
    await expect(
      enumerateTargets(
        api({
          getSelected: vi.fn(async () =>
            Promise.reject(new Error("no access")),
          ),
        }),
        "selected",
        new AbortController().signal,
      ),
    ).rejects.toThrow("no access");
  });
});
