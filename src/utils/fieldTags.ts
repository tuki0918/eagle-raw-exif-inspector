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

function childrenOf(value: unknown): [string, unknown][] {
  const container =
    typeof value === "string" ? parseJsonContainer(value) : value;
  if (container === null || typeof container !== "object") return [];
  if (Array.isArray(container)) {
    return container.map((child, index) => [String(index), child]);
  }
  return Object.entries(container);
}

const ANY_DEPTH_PREFIX = "*.";

/** The path a `*.` name matches at the end of a displayed path, or null for an exact name. */
function anyDepthSuffix(name: string): string | null {
  if (!name.startsWith(ANY_DEPTH_PREFIX)) return null;
  const suffix = name.slice(ANY_DEPTH_PREFIX.length);
  return suffix === "" ? null : suffix;
}

/** The tag name for a field name: `*.seed` tags as `seed`. */
export function tagNameOf(name: string): string {
  return anyDepthSuffix(name) ?? name;
}

/**
 * Finds values for each field name. A name matches the node at exactly that
 * path, as the inspector displays it with full paths on (e.g. `seed` is only
 * the top-level key, `Comment[0].seed` the one inside `Comment`). A name
 * starting with `*.` matches its path at any depth: `*.seed` matches `seed`,
 * `parameters.seed` and `Comment[0].seed`. Matching is case-sensitive.
 */
export function extractFieldValues(
  metadata: Record<string, unknown>,
  names: readonly string[],
): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  const exact = new Set(names.filter((name) => anyDepthSuffix(name) === null));
  const anyDepth = names.flatMap((name) => {
    const suffix = anyDepthSuffix(name);
    return suffix === null ? [] : [[name, `.${suffix}`, suffix] as const];
  });
  const add = (name: string, value: unknown) => {
    const values = found.get(name) ?? new Set<string>();
    for (const text of valuesOf(value)) values.add(text);
    if (values.size > 0) found.set(name, values);
  };
  // Objects on the current recursion path; shared (non-cyclic) references are still walked.
  const ancestors = new Set<object>([metadata]);

  const visit = (
    key: string,
    value: unknown,
    parent: string,
    depth: number,
  ) => {
    const displayPath = formatFieldNameFull(key, parent);
    if (exact.has(displayPath)) add(displayPath, value);
    for (const [name, dottedSuffix, suffix] of anyDepth) {
      if (displayPath === suffix || displayPath.endsWith(dottedSuffix)) {
        add(name, value);
      }
    }

    if (depth >= MAX_DEPTH) return;
    const isObject = value !== null && typeof value === "object";
    if (isObject) {
      if (ancestors.has(value)) return;
      ancestors.add(value);
    }
    const path = parent ? `${parent}.${key}` : key;
    for (const [childKey, child] of childrenOf(value)) {
      visit(childKey, child, path, depth + 1);
    }
    if (isObject) ancestors.delete(value);
  };

  for (const [key, value] of Object.entries(metadata)) {
    visit(key, value, "", 0);
  }

  const result = new Map<string, string[]>();
  for (const name of names) {
    const values = found.get(name);
    if (values) result.set(name, [...values]);
  }
  return result;
}

/** `Name:Value` tags (`*.` dropped from the name); values over the length limit are dropped and counted per field name. */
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
        candidates.add(`${tagNameOf(name)}:${value}`);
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
