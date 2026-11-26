/**
 * D-46 (8b.4): every code path that stores into private/uploads registers the file
 * (`registerUpload`), and the cleanup actions check the uploader before deleting.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(p));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(p.replace(/\\/g, "/"));
  }
  return out;
}

const files = listSourceFiles("src")
  .filter((f) => !f.startsWith("src/lib/storage/"))
  .map((f) => ({ f, src: fs.readFileSync(f, "utf8") }));

describe("uploads registry wiring", () => {
  it("every privateStorage store is followed by registerUpload in the same file", () => {
    const stores = files.filter(({ src }) => /privateStorage\.(uploadFile|uploadStream)\(/.test(src));
    expect(stores.length).toBeGreaterThanOrEqual(8); // 8 files, 9 store calls (8b.4)
    expect(stores.filter(({ src }) => !/\bregisterUpload\(/.test(src)).map(({ f }) => f)).toEqual([]);
  });

  it("cleanup actions (delete a not-yet-attached file) check the uploader", () => {
    for (const f of ["src/server/actions/chat-upload.ts", "src/server/actions/feed-upload.ts", "src/server/actions/announcement-file-upload.ts"]) {
      expect(fs.readFileSync(f, "utf8"), f).toMatch(/mayDeleteUnattached\(/);
    }
  });
});
