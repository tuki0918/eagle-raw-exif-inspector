import path from "node:path";
import { parseMetadata, readMetadataForBatch } from "@/utils/exif";
import ExifReader from "exifreader";

vi.mock("@/lib/novelai", () => ({
  extractNovelAIMetadata: async () => null,
}));

const fixture = (name: string) => path.resolve(__dirname, "../..", name);

describe("readMetadataForBatch", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns ok with metadata for an ordinary image", async () => {
    const result = await readMetadataForBatch(fixture("docs/sample1.png"));
    expect(result.kind).toBe("ok");
  });

  it("returns error for a missing file", async () => {
    const result = await readMetadataForBatch(fixture("docs/missing-dog.jpg"));
    expect(result).toMatchObject({ kind: "error" });
  });

  it("returns error for a corrupt file", async () => {
    const result = await readMetadataForBatch(fixture("package.json"));
    expect(result).toEqual({ kind: "error", message: "Invalid image format" });
  });

  it("returns empty when the file has no metadata", async () => {
    vi.spyOn(ExifReader, "load").mockRejectedValue(
      new ExifReader.errors.MetadataMissingError(),
    );
    expect(await readMetadataForBatch("cat.jpg")).toEqual({ kind: "empty" });
  });
});

describe("parseMetadata (inspector API)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("still returns null for missing, corrupt and empty files and logs the failure", async () => {
    expect(await parseMetadata(fixture("docs/missing-dog.jpg"))).toBeNull();
    expect(await parseMetadata(fixture("package.json"))).toBeNull();
    vi.spyOn(ExifReader, "load").mockRejectedValue(
      new ExifReader.errors.MetadataMissingError(),
    );
    expect(await parseMetadata("cat.jpg")).toBeNull();
    expect(console.error).toHaveBeenCalledTimes(3);
  });
});
