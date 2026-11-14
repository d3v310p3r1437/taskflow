import { describe, it, expect } from "vitest";
import {
  checkContentLength, decodeFileNameHeader, headOnlyUpload, isSameOriginRequest,
} from "./upload-request";
import { precheckUpload, validateUpload, UPLOAD_LIMITS, UPLOAD_PRESETS } from "./validate-upload";

const MB = 1024 * 1024;

describe("upload-request helpers (D-18)", () => {
  it("decodeFileNameHeader: кирилл нэр, буруу кодчлол/хоосон/урт → null", () => {
    expect(decodeFileNameHeader(encodeURIComponent("Тайлан 2026.pdf"))).toBe("Тайлан 2026.pdf");
    expect(decodeFileNameHeader("%E0%A4%A")).toBeNull();
    expect(decodeFileNameHeader("")).toBeNull();
    expect(decodeFileNameHeader(null)).toBeNull();
    expect(decodeFileNameHeader("a".repeat(2000))).toBeNull();
  });

  it("isSameOriginRequest: Origin байхгүй → зөвшөөрнө, өөр host → татгалзана", () => {
    expect(isSameOriginRequest(null, "10.0.0.5:3000")).toBe(true);
    expect(isSameOriginRequest("http://10.0.0.5:3000", "10.0.0.5:3000")).toBe(true);
    expect(isSameOriginRequest("http://evil.example", "10.0.0.5:3000")).toBe(false);
    expect(isSameOriginRequest("null", "10.0.0.5:3000")).toBe(false);
    expect(isSameOriginRequest("http://10.0.0.5:3000", null)).toBe(false);
  });

  it("checkContentLength: body уншихаас өмнө хэт том/хоосон", () => {
    expect(checkContentLength("100", 100)).toBe("ok");
    expect(checkContentLength("101", 100)).toBe("too-large");
    expect(checkContentLength("0", 100)).toBe("missing-or-empty");
    expect(checkContentLength("abc", 100)).toBe("missing-or-empty");
    expect(checkContentLength(null, 100)).toBe("ok"); // chunked — stream cap хамгаална
  });

  it("precheckUpload: модулийн preset-ээс хатуу хязгаар (Q-33)", () => {
    const repo = { types: UPLOAD_PRESETS.repository, maxBytes: UPLOAD_LIMITS.repository };
    expect(precheckUpload("a.zip", "application/zip", repo)).toMatchObject({ ok: true, ext: "zip", maxBytes: 50 * MB });
    const feed = { types: UPLOAD_PRESETS.feed, maxBytes: { image: UPLOAD_LIMITS.image, video: UPLOAD_LIMITS.repository } };
    expect(precheckUpload("v.mp4", "video/mp4", feed)).toMatchObject({ ok: true, maxBytes: 50 * MB });
    expect(precheckUpload("p.png", "image/png", feed)).toMatchObject({ ok: true, maxBytes: 5 * MB });
    expect(precheckUpload("d.pdf", "application/pdf", { types: UPLOAD_PRESETS.chat })).toMatchObject({ ok: true, maxBytes: 20 * MB });
    expect(precheckUpload("x.exe", "", { types: UPLOAD_PRESETS.repository }).ok).toBe(false);
    expect(precheckUpload("d.pdf", "image/png", { types: UPLOAD_PRESETS.chat }).ok).toBe(false);
  });

  it("headOnlyUpload + validateUpload: magic bytes-ийг head-ээс шалгана", async () => {
    const pdfHead = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    const ok = await validateUpload(headOnlyUpload("a.pdf", "application/pdf", 9_000_000, pdfHead), { types: UPLOAD_PRESETS.chat });
    expect(ok).toMatchObject({ ok: true, file: { ext: "pdf", size: 9_000_000 } });
    const bad = await validateUpload(headOnlyUpload("a.pdf", "application/pdf", 10, new Uint8Array([0x4d, 0x5a])), { types: UPLOAD_PRESETS.chat });
    expect(bad.ok).toBe(false);
  });
});
