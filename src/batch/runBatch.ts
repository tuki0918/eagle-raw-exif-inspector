import type { BatchReadResult } from "@/utils/exif";
import { buildTags, extractFieldValues, mergeTags } from "@/utils/fieldTags";

export const SUPPORTED_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const ERROR_DETAIL_LIMIT = 50;
export const READ_TIMEOUT_MS = 30_000;

export type BatchScope = "selected" | "library";
export type StopReason = "stopped" | "libraryChanged";
export type BatchOutcome = "completed" | StopReason;

export type ItemApi = Pick<
  typeof eagle.item,
  "get" | "getById" | "getSelected"
>;

export interface BatchProgress {
  total: number;
  processed: number;
  updated: number;
  skipped: number;
  errors: number;
  /** Items in which each field name matched at least one value. */
  fieldMatches: Record<string, number>;
  /** Values of each field name left untagged for exceeding MAX_TAG_VALUE_LENGTH. */
  fieldTooLong: Record<string, number>;
  /** First ERROR_DETAIL_LIMIT errors; `errors` keeps the exact count. */
  errorDetails: { name: string; message: string }[];
}

class Halted extends Error {
  readonly reason: StopReason;
  constructor(reason: StopReason) {
    super(reason);
    this.reason = reason;
  }
}

/**
 * The run invariant, checked after every await before ids are used or tags written:
 * the run was not stopped, and Eagle still has the library that was open when Run was pressed.
 */
function haltReason(signal: AbortSignal): StopReason {
  return signal.reason === "libraryChanged" ? "libraryChanged" : "stopped";
}

function guard(signal: AbortSignal, isSameLibrary: () => boolean) {
  return () => {
    if (signal.aborted) throw new Halted(haltReason(signal));
    if (!isSameLibrary()) throw new Halted("libraryChanged");
  };
}

function isSupported(ext: string | undefined): boolean {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(
    (ext ?? "").toLowerCase(),
  );
}

/** Settles with `promise`, or rejects with Halted on abort / an Error on timeout; always cleans up. */
function settle<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  timeoutMs?: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            cleanup();
            reject(new Error(`Timed out after ${timeoutMs / 1000}s`));
          }, timeoutMs);
    const onAbort = () => {
      cleanup();
      reject(new Halted(haltReason(signal)));
    };
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort);
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}

/**
 * Eligible item ids, enumerated when Run is pressed. Rejects with a StopReason when
 * stopped or when the library changes before the list is complete.
 */
export async function enumerateTargets(
  api: ItemApi,
  scope: BatchScope,
  signal: AbortSignal,
  isSameLibrary: () => boolean = () => true,
): Promise<string[]> {
  const check = guard(signal, isSameLibrary);
  const ids = new Set<string>();
  try {
    check();
    if (scope === "selected") {
      const items = await settle(api.getSelected(), signal);
      check();
      for (const item of items) {
        if (!item.isDeleted && isSupported(item.ext)) ids.add(item.id);
      }
    } else {
      for (const ext of SUPPORTED_EXTENSIONS) {
        const items = await settle(
          api.get({ ext, fields: ["id", "isDeleted"] }),
          signal,
        );
        check();
        for (const item of items) {
          if (item.id && !item.isDeleted) ids.add(item.id);
        }
      }
    }
  } catch (error) {
    if (error instanceof Halted) throw error.reason;
    throw error;
  }
  return [...ids];
}

function emptyProgress(total: number, names: readonly string[]): BatchProgress {
  return {
    total,
    processed: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    fieldMatches: Object.fromEntries(names.map((name) => [name, 0])),
    fieldTooLong: Object.fromEntries(names.map((name) => [name, 0])),
    errorDetails: [],
  };
}

function snapshot(progress: BatchProgress): BatchProgress {
  return {
    ...progress,
    fieldMatches: { ...progress.fieldMatches },
    fieldTooLong: { ...progress.fieldTooLong },
    errorDetails: [...progress.errorDetails],
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isPresent(item: EagleItem | null | undefined): item is EagleItem {
  return !!item && !item.isDeleted;
}

type ItemResult =
  | { kind: "updated" }
  | { kind: "skipped" }
  | { kind: "error"; name: string; message: string };

/** What extraction observed for one item; recorded whether or not the save succeeds. */
type ItemFacts = { matched: string[]; tooLong: Map<string, number> };

export async function runBatch({
  ids,
  names,
  api,
  readMetadata,
  signal,
  isSameLibrary = () => true,
  onProgress = () => {},
  timeoutMs = READ_TIMEOUT_MS,
}: {
  ids: readonly string[];
  names: readonly string[];
  api: Pick<ItemApi, "getById">;
  readMetadata: (fileURL: string) => Promise<BatchReadResult>;
  /** Aborted with a StopReason by the caller. */
  signal: AbortSignal;
  isSameLibrary?: () => boolean;
  onProgress?: (progress: BatchProgress) => void;
  timeoutMs?: number;
}): Promise<{ progress: BatchProgress; outcome: BatchOutcome }> {
  const progress = emptyProgress(ids.length, names);
  const check = guard(signal, isSameLibrary);

  const processItem = async (
    id: string,
    facts: ItemFacts,
  ): Promise<ItemResult> => {
    let name = id;
    try {
      const item = await settle(api.getById(id), signal);
      check();
      if (!isPresent(item)) return { kind: "skipped" };
      name = item.name;

      const read = await settle(readMetadata(item.fileURL), signal, timeoutMs);
      check();
      if (read.kind === "error") {
        return { kind: "error", name, message: read.message };
      }

      const values =
        read.kind === "ok"
          ? extractFieldValues(read.data, names)
          : new Map<string, string[]>();
      facts.matched = [...values.keys()];
      if (values.size === 0) return { kind: "skipped" };

      const { candidates, tooLong } = buildTags(values);
      facts.tooLong = tooLong;
      if (candidates.length === 0) return { kind: "skipped" };

      // Re-read right before writing so tags added meanwhile are kept.
      const fresh = await settle(api.getById(id), signal);
      check();
      if (!isPresent(fresh)) return { kind: "skipped" };

      const merged = mergeTags(fresh.tags ?? [], candidates);
      if (merged.added.length === 0) return { kind: "skipped" };
      fresh.tags = merged.tags;
      // An in-flight save is allowed to settle; it is not raced against Stop.
      if ((await fresh.save()) === false) {
        return { kind: "error", name, message: "Eagle did not save the tags" };
      }
      return { kind: "updated" };
    } catch (error) {
      if (error instanceof Halted) throw error;
      return { kind: "error", name, message: message(error) };
    }
  };

  onProgress(snapshot(progress));
  let outcome: BatchOutcome = "completed";
  for (const id of ids) {
    const facts: ItemFacts = { matched: [], tooLong: new Map() };
    let result: ItemResult;
    try {
      check();
      result = await processItem(id, facts);
    } catch (error) {
      if (!(error instanceof Halted)) throw error;
      outcome = error.reason;
      break;
    }

    progress.processed++;
    for (const field of facts.matched) progress.fieldMatches[field]++;
    for (const [field, count] of facts.tooLong) {
      progress.fieldTooLong[field] += count;
    }
    if (result.kind === "error") {
      progress.errors++;
      if (progress.errorDetails.length < ERROR_DETAIL_LIMIT) {
        progress.errorDetails.push({
          name: result.name,
          message: result.message,
        });
      }
    } else if (result.kind === "updated") {
      progress.updated++;
    } else {
      progress.skipped++;
    }
    onProgress(snapshot(progress));
  }

  // A Stop that arrived during the last in-flight save is still reported.
  if (outcome === "completed") {
    try {
      check();
    } catch (error) {
      if (!(error instanceof Halted)) throw error;
      outcome = error.reason;
    }
  }

  return { progress: snapshot(progress), outcome };
}
