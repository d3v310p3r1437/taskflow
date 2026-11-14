import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { LocalStorageProvider } from "./local";

let root: string;
let base: string;
let provider: LocalStorageProvider;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "tf-storage-"));
  base = path.join(root, "uploads");
  await fs.mkdir(base, { recursive: true });
  provider = new LocalStorageProvider(base, "/uploads");
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "../../evil.html", { type: "image/png" });

describe("LocalStorageProvider замын хамгаалалт", () => {
  it("UUID нэр + серверийн өргөтгөлөөр хадгална (file.name-ийн өргөтгөл/замыг үл тооно)", async () => {
    const { url, key } = await provider.uploadFile(png(), "chat/org", { ext: "png" });
    expect(key).toMatch(/^chat\/org\/[0-9a-f-]{36}\.png$/);
    expect(url).toBe(`/uploads/${key}`);
    expect(await provider.stat(key)).toEqual({ size: 4 });
  });

  it("HR-001/PLAT-001: traversal хавтас → алдаа, baseDir-ээс гадна юу ч бичигдэхгүй", async () => {
    await expect(provider.uploadFile(png(), "../outside", { ext: "png" })).rejects.toThrow();
    await expect(provider.uploadFile(png(), "org/../../outside", { ext: "png" })).rejects.toThrow();
    await expect(provider.uploadFile(png(), "chat/org", { ext: "../x" })).rejects.toThrow();
    expect(await fs.readdir(root)).toEqual(["uploads"]);
  });

  it("QUIZ-006: baseDir-ээс гадуурх файлыг deleteFile устгахгүй", async () => {
    const victim = path.join(root, "victim.txt");
    await fs.writeFile(victim, "keep");
    await provider.deleteFile("../victim.txt");
    await provider.deleteFile(victim);
    expect(await fs.readFile(victim, "utf8")).toBe("keep");
    expect(await provider.stat("../victim.txt")).toBeNull();
  });
});

describe("LocalStorageProvider.uploadStream (D-18)", () => {
  const streamOf = (...chunks: number[][]) =>
    new ReadableStream<Uint8Array>({
      start(c) { for (const ch of chunks) c.enqueue(new Uint8Array(ch)); c.close(); },
    });

  it("хязгаар дотор: файл хадгалж, хэмжээ + head буцаана", async () => {
    const r = await provider.uploadStream(streamOf([1, 2, 3], [4, 5]), "repository/org", { ext: "pdf", maxBytes: 10 });
    expect(r.key).toMatch(/^repository\/org\/[0-9a-f-]{36}\.pdf$/);
    expect(r.size).toBe(5);
    expect([...r.head]).toEqual([1, 2, 3, 4, 5]);
    expect(await provider.stat(r.key)).toEqual({ size: 5 });
  });

  it("хязгаар хэтэрвэл таслаж, хагас файлыг (.part) үлдээхгүй", async () => {
    await expect(
      provider.uploadStream(streamOf([1, 2, 3], [4, 5, 6]), "feed/org2", { ext: "mp4", maxBytes: 4 }),
    ).rejects.toMatchObject({ name: "UploadTooLargeError" });
    expect(await fs.readdir(path.join(base, "feed", "org2"))).toEqual([]);
  });

  it("аюултай хавтас/өргөтгөлийг татгалзана", async () => {
    await expect(provider.uploadStream(streamOf([1]), "../x", { ext: "pdf", maxBytes: 4 })).rejects.toThrow();
    await expect(provider.uploadStream(streamOf([1]), "chat/org", { ext: "p/df", maxBytes: 4 })).rejects.toThrow();
  });
});
