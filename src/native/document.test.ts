import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// A small file system in memory: the paths that exist, and what was done to them.
const fs = vi.hoisted(() => {
  const exists = new Set<string>();
  const log: string[] = [];
  const join = (parts: unknown[]) =>
    parts.map((p) => (typeof p === "string" ? p : (p as { uri: string }).uri)).join("/");
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return exists.has(this.uri);
    }
    create(options: unknown) {
      log.push(`mkdir ${this.uri} ${JSON.stringify(options)}`);
      exists.add(this.uri);
    }
    delete() {
      log.push(`rm -r ${this.uri}`);
      for (const path of exists) if (path.startsWith(this.uri)) exists.delete(path);
    }
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return exists.has(this.uri);
    }
    delete() {
      log.push(`rm ${this.uri}`);
      exists.delete(this.uri);
    }
    async move(to: File, options: unknown) {
      log.push(`mv ${this.uri} ${to.uri} ${JSON.stringify(options)}`);
      exists.delete(this.uri);
      exists.add(to.uri);
      this.uri = to.uri;
    }
  }
  return { exists, log, Directory, File, Paths: { cache: new Directory("cache:") } };
});
vi.mock("expo-file-system", () => fs);

const print = vi.hoisted(() => ({
  printToFileAsync: vi.fn<(options: unknown) => Promise<{ uri: string; numberOfPages: number }>>(
    async () => {
      fs.exists.add("cache:/Print/1A2B.pdf");
      return { uri: "cache:/Print/1A2B.pdf", numberOfPages: 1 };
    },
  ),
}));
vi.mock("expo-print", () => print);

const sharing = vi.hoisted(() => ({
  shareAsync: vi.fn<(url: string, options: unknown) => Promise<void>>(async () => undefined),
}));
vi.mock("expo-sharing", () => sharing);

const { dropAllPdfs, dropPdf, makePdf, sharePdf } = await import("./document.ts");

beforeEach(() => {
  fs.exists.clear();
  fs.log.length = 0;
  vi.clearAllMocks();
});

describe("the PDF of a trip", () => {
  test("is printed on an A4 page and moved, under its name, to a folder of its own", async () => {
    const uri = await makePdf("<p>trip</p>", "Rutsa - Trip - 2026-12-22.pdf", {
      width: 595,
      height: 842,
    });
    expect(print.printToFileAsync).toHaveBeenCalledWith({
      html: "<p>trip</p>",
      width: 595,
      height: 842,
    });
    expect(uri).toBe("cache:/documents/Rutsa - Trip - 2026-12-22.pdf");
    expect(fs.exists.has(uri)).toBe(true);
    expect(fs.exists.has("cache:/Print/1A2B.pdf")).toBe(false);
    expect(fs.log).toContain(`mv cache:/Print/1A2B.pdf ${uri} {"overwrite":true}`);
  });

  test("goes to the share sheet as a PDF", async () => {
    await sharePdf("cache:/documents/a.pdf", "Share");
    expect(sharing.shareAsync).toHaveBeenCalledWith("cache:/documents/a.pdf", {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: "Share",
    });
  });

  test("is deleted, and one already gone is no failure", () => {
    fs.exists.add("cache:/documents/a.pdf");
    dropPdf("cache:/documents/a.pdf");
    expect(fs.exists.has("cache:/documents/a.pdf")).toBe(false);
    expect(() => dropPdf("cache:/documents/a.pdf")).not.toThrow();
  });

  test("every PDF left goes with its folder", () => {
    fs.exists.add("cache:/documents");
    fs.exists.add("cache:/documents/a.pdf");
    fs.exists.add("cache:/documents/b.pdf");
    dropAllPdfs();
    expect([...fs.exists]).toEqual([]);
    expect(() => dropAllPdfs()).not.toThrow();
  });
});
