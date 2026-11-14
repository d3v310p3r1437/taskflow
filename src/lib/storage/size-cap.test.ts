import { describe, it, expect } from "vitest";
import { Readable, Writable } from "stream";
import { pipeline } from "stream/promises";
import { createSizeCapTransform, UploadTooLargeError } from "./size-cap";

function sinkInto(out: number[]) {
  return new Writable({ write(c: Buffer, _e, cb) { out.push(...c); cb(); } });
}

describe("createSizeCapTransform (D-18)", () => {
  it("хязгаартай тэнцүү хэмжээг дамжуулна, bytes/head зөв", async () => {
    const cap = createSizeCapTransform(4, 3);
    const out: number[] = [];
    await pipeline(Readable.from([Buffer.from([1, 2]), Buffer.from([3, 4])]), cap, sinkInto(out));
    expect(out).toEqual([1, 2, 3, 4]);
    expect(cap.bytes).toBe(4);
    expect([...cap.head]).toEqual([1, 2, 3]);
  });

  it("хязгаараас илүү бол UploadTooLargeError-оор таслана, хэтэрсэн chunk доош очихгүй", async () => {
    const cap = createSizeCapTransform(2);
    const out: number[] = [];
    await expect(
      pipeline(Readable.from([Buffer.from([1, 2]), Buffer.from([3])]), cap, sinkInto(out)),
    ).rejects.toBeInstanceOf(UploadTooLargeError);
    expect(out).toEqual([1, 2]);
  });
});
