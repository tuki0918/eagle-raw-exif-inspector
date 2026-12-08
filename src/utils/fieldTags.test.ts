import {
  buildTags,
  extractFieldValues,
  mergeTags,
  parseFieldNames,
} from "@/utils/fieldTags";

const values = (metadata: Record<string, unknown>, ...names: string[]) =>
  Object.fromEntries(extractFieldValues(metadata, names));

describe("parseFieldNames", () => {
  it("splits by line, trims, drops blanks and duplicates, keeps commas literal", () => {
    expect(parseFieldNames(" seed \n\n dog,cat\r\nseed\n  \nsteps")).toEqual([
      "seed",
      "dog,cat",
      "steps",
    ]);
  });
});

describe("extractFieldValues", () => {
  it("matches a bare key at any depth", () => {
    expect(values({ a: { b: { seed: 42 } }, seed: 7 }, "seed")).toEqual({
      seed: ["42", "7"], // depth-first document order
    });
  });

  it("matches the displayed path including array indexes", () => {
    const metadata = { Comment: [{ seed: 1 }, { seed: 2 }], list: ["dog"] };
    expect(values(metadata, "Comment[0].seed", "list[0]")).toEqual({
      "Comment[0].seed": ["1"],
      "list[0]": ["dog"],
    });
  });

  it("does not match array indexes as bare keys", () => {
    expect(values({ list: ["dog"] }, "0")).toEqual({});
  });

  it("matches numeric object keys as bare keys and by the displayed path", () => {
    const metadata = { dog: { "0": "cat" }, bird: ["fish"] };
    expect(values(metadata, "0", "dog[0]", "bird[0]")).toEqual({
      "0": ["cat"],
      "dog[0]": ["cat"],
      "bird[0]": ["fish"],
    });
  });

  it("walks shared object references under every path", () => {
    const branch = { seed: 5 };
    expect(values({ a: branch, b: branch }, "b.seed", "a.seed")).toEqual({
      "b.seed": ["5"],
      "a.seed": ["5"],
    });
  });

  it("matches a literal dotted key and a nested path with the same text", () => {
    expect(values({ "a.b": "dog", a: { b: "cat" } }, "a.b")).toEqual({
      "a.b": ["dog", "cat"],
    });
  });

  it("matches literal comma keys", () => {
    expect(values({ "dog,cat": "bird" }, "dog,cat")).toEqual({
      "dog,cat": ["bird"],
    });
  });

  it("is case-sensitive", () => {
    expect(values({ Seed: 1 }, "seed")).toEqual({});
  });

  it("recurses into JSON strings (objects and arrays)", () => {
    const metadata = {
      Comment: JSON.stringify({ sampler: "dog", nested: [{ seed: 3 }] }),
    };
    expect(values(metadata, "sampler", "Comment.nested[0].seed")).toEqual({
      sampler: ["dog"],
      "Comment.nested[0].seed": ["3"],
    });
  });

  it("emits no tag for objects or JSON-string containers themselves", () => {
    expect(
      values({ Comment: { a: 1 }, Raw: '{"a":1}' }, "Comment", "Raw"),
    ).toEqual({});
  });

  it("keeps 0 and false, drops empty and whitespace-only values", () => {
    expect(
      values({ n: 0, b: false, e: "", w: "  \n " }, "n", "b", "e", "w"),
    ).toEqual({
      n: ["0"],
      b: ["false"],
    });
  });

  it("collapses whitespace and trims", () => {
    expect(values({ s: "  big\n\t dog  " }, "s")).toEqual({ s: ["big dog"] });
  });

  it("takes primitive elements of mixed arrays and skips object elements", () => {
    expect(
      values({ tags: ["dog", 1, { x: "cat" }, null, ""] }, "tags"),
    ).toEqual({
      tags: ["dog", "1"],
    });
  });

  it("dedupes repeated matches", () => {
    expect(
      values({ seed: 1, a: { seed: 1 }, b: { seed: "1" } }, "seed"),
    ).toEqual({
      seed: ["1"],
    });
  });

  it("survives cycles", () => {
    const metadata: Record<string, unknown> = { seed: 1 };
    metadata.self = metadata;
    expect(values(metadata, "seed")).toEqual({ seed: ["1"] });
  });
});

describe("buildTags", () => {
  it("builds Name:Value tags and counts values over 100 characters per field after normalization", () => {
    const exact = "a".repeat(100);
    const over = `${"a".repeat(99)}  bb`; // collapses to 102 characters
    const valuesByName = extractFieldValues({ x: exact, y: over, z: "dog" }, [
      "x",
      "y",
      "z",
    ]);
    expect(buildTags(valuesByName)).toEqual({
      candidates: [`x:${exact}`, "z:dog"],
      tooLong: new Map([["y", 1]]),
    });
  });

  it("counts length in code points", () => {
    const emoji = "🐶".repeat(100);
    expect(buildTags(new Map([["e", [emoji]]]))).toEqual({
      candidates: [`e:${emoji}`],
      tooLong: new Map(),
    });
  });
});

describe("mergeTags", () => {
  it("keeps existing tags in order and appends only new ones", () => {
    expect(mergeTags(["cat", "seed:1"], ["seed:1", "steps:2"])).toEqual({
      tags: ["cat", "seed:1", "steps:2"],
      added: ["steps:2"],
    });
  });

  it("compares exact strings", () => {
    expect(mergeTags(["Seed:1"], ["seed:1"]).added).toEqual(["seed:1"]);
  });
});
