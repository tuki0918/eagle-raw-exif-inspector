import { formatFieldNameFull } from "@/utils/formatFieldName";

export const MAX_TAG_VALUE_LENGTH = 100;
const MAX_DEPTH = 32;

/** One field name per line; trimmed, blank lines and duplicates dropped. Commas are literal. */
export function parseFieldNames(input: string): string[] {
  const names = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return [...new Set(names)];
}

function parseJsonContainer(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function primitiveText(value: unknown): string | null {
  if (typeof value === "string") {
    if (parseJsonContainer(value) !== undefined) return null;
    const text = value.trim().replace(/\s+/g, " ");
    return text === "" ? null : text;
  }
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  return null;
}

/** Tag text for a matched value: primitives, or one entry per primitive array element. */
function valuesOf(value: unknown): string[] {
  const entries = Array.isArray(value) ? value : [value];
  return entries.map(primitiveText).filter((text) => text !== null);
}

/** Child entries, flagged when they are array elements (those match only by path). */
function childrenOf(value: unknown): [string, unknown, boolean][] {
  const container =
    typeof value === "string" ? parseJsonContainer(value) : value;
  if (container === null || typeof container !== "object") return [];
  if (Array.isArray(container)) {
    return container.map((child, index) => [String(index), child, true]);
  }
  return Object.entries(container).map(([key, child]) => [key, child, false]);
}

/**
 * Finds values for each field name. A name matches a node when it equals the
 * path the inspector displays (e.g. `Comment[0].seed`) or the node's object
 * key at any depth. Matching is exact and case-sensitive.
 */
export function extractFieldValues(
  metadata: Record<string, unknown>,
  names: readonly string[],
): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  const wanted = new Set(names);
  // Objects on the current recursion path; shared (non-cyclic) references are still walked.
  const ancestors = new Set<object>([metadata]);

  const visit = (
    key: string,
    value: unknown,
    parent: string,
    isArrayElement: boolean,
    depth: number,
  ) => {
    const displayPath = formatFieldNameFull(key, parent);
    const matches = [displayPath];
    if (!isArrayElement) matches.push(key);
    for (const name of new Set(matches)) {
      if (!wanted.has(name)) continue;
      const values = found.get(name) ?? new Set<string>();
      for (const text of valuesOf(value)) values.add(text);
      if (values.size > 0) found.set(name, values);
    }

    if (depth >= MAX_DEPTH) return;
    const isObject = value !== null && typeof value === "object";
    if (isObject) {
      if (ancestors.has(value)) return;
      ancestors.add(value);
    }
    const path = parent ? `${parent}.${key}` : key;
    for (const [childKey, child, childIsElement] of childrenOf(value)) {
      visit(childKey, child, path, childIsElement, depth + 1);
    }
    if (isObject) ancestors.delete(value);
  };

  for (const [key, value] of Object.entries(metadata)) {
    visit(key, value, "", false, 0);
  }

  const result = new Map<string, string[]>();
  for (const name of names) {
    const values = found.get(name);
    if (values) result.set(name, [...values]);
  }
  return result;
}

/** `Name:Value` tags; values over the length limit are dropped and counted per name. */
export function buildTags(valuesByName: Map<string, string[]>): {
  candidates: string[];
  tooLong: Map<string, number>;
} {
  const candidates = new Set<string>();
  const tooLong = new Map<string, number>();
  for (const [name, values] of valuesByName) {
    for (const value of values) {
      if ([...value].length > MAX_TAG_VALUE_LENGTH) {
        tooLong.set(name, (tooLong.get(name) ?? 0) + 1);
      } else {
        candidates.add(`${name}:${value}`);
      }
    }
  }
  return { candidates: [...candidates], tooLong };
}

/** Appends candidates not already present (exact string match). Existing tags keep their order. */
export function mergeTags(
  existing: readonly string[],
  candidates: readonly string[],
): { tags: string[]; added: string[] } {
  const present = new Set(existing);
  const added = candidates.filter((tag) => !present.has(tag));
  return { tags: [...existing, ...added], added };
}
