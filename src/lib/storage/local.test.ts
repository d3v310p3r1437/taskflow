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
