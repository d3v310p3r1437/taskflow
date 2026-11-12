import { describe, it, expect } from "vitest";
import {
  validateUpload, UPLOAD_LIMITS, UPLOAD_PRESETS, sanitizeDisplayName, mimeForStoredExtension, fileExtension,
} from "./validate-upload";

const PNG  = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG  = [0xff, 0xd8, 0xff, 0xe0];
const PDF  = [0x25, 0x50, 0x44, 0x46, 0x2d];
const ZIP  = [0x50, 0x4b, 0x03, 0x04];
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const MP4  = [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70];

function makeFile(name: string, type: string, head: number[], size?: number): File {
  const f = new File([new Uint8Array([...head, ...new Array(32).fill(0x41)])], name, { type });
  // Хэмжээг дуурайх (агуулгыг их болгохгүйгээр)
  if (size !== undefined) Object.defineProperty(f, "size", { value: size });
  return f;
}

describe("validateUpload (Q-33)", () => {
  it("зөв PNG зураг → серверийн ext/mime", async () => {
    const r = await validateUpload(makeFile("Зураг.PNG", "image/png", PNG), { types: UPLOAD_PRESETS.image });
    expect(r).toMatchObject({ ok: true, file: { ext: "png", mime: "image/png", kind: "image", safeName: "Зураг.PNG" } });
  });

  it(".jpeg өргөтгөл → canonical 'jpg'", async () => {
    const r = await validateUpload(makeFile("a.jpeg", "image/jpeg", JPG), { types: UPLOAD_PRESETS.image });
    expect(r.ok && r.file.ext).toBe("jpg");
  });

  it("хоосон / байхгүй файл", async () => {
    expect((await validateUpload(null, { types: UPLOAD_PRESETS.image })).ok).toBe(false);
    expect((await validateUpload(makeFile("a.png", "image/png", [], 0), { types: UPLOAD_PRESETS.image })).ok).toBe(false);
  });

  it("allowlist-д байхгүй өргөтгөл (html/svg/js/exe) татгалзана", async () => {
    for (const n of ["x.html", "x.svg", "x.js", "x.exe", "noext"]) {
      const r = await validateUpload(makeFile(n, "image/png", PNG), { types: UPLOAD_PRESETS.repository });
      expect(r.ok, n).toBe(false);
    }
  });

  it("preset-д ороогүй төрөл: зургийн upload-д PDF орохгүй", async () => {
    const r = await validateUpload(makeFile("a.pdf", "application/pdf", PDF), { types: UPLOAD_PRESETS.image });
    expect(r.ok).toBe(false);
  });

  it("magic bytes таарахгүй (HTML-ийг .png гэж нэрлэсэн) → татгалзана", async () => {
    const html = Array.from(new TextEncoder().encode("<html><script>alert(1)</script>"));
    const r = await validateUpload(makeFile("evil.png", "image/png", html), { types: UPLOAD_PRESETS.image });
    expect(r).toEqual({ ok: false, error: "Файлын агуулга зарласан төрөлтэй таарахгүй байна." });
  });

  it("клиентийн MIME өргөтгөлтэй зөрвөл татгалзана; хоосон/octet-stream MIME зөвшөөрнө", async () => {
    expect((await validateUpload(makeFile("a.png", "text/html", PNG), { types: UPLOAD_PRESETS.image })).ok).toBe(false);
    expect((await validateUpload(makeFile("a.png", "", PNG), { types: UPLOAD_PRESETS.image })).ok).toBe(true);
    expect((await validateUpload(makeFile("a.png", "application/octet-stream", PNG), { types: UPLOAD_PRESETS.image })).ok).toBe(true);
  });

  it("хэмжээ: зураг 5MB, баримт 20MB (анхдагч)", async () => {
    const big = UPLOAD_LIMITS.image + 1;
    const img = await validateUpload(makeFile("a.png", "image/png", PNG, big), { types: UPLOAD_PRESETS.chat });
    expect(img).toEqual({ ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой." });
    const pdf = await validateUpload(makeFile("a.pdf", "application/pdf", PDF, big), { types: UPLOAD_PRESETS.chat });
    expect(pdf.ok).toBe(true);
    const pdfBig = await validateUpload(makeFile("a.pdf", "application/pdf", PDF, UPLOAD_LIMITS.document + 1), { types: UPLOAD_PRESETS.chat });
    expect(pdfBig.ok).toBe(false);
  });

  it("хэмжээ: файлын сан 50MB (maxBytes тоо)", async () => {
    const policy = { types: UPLOAD_PRESETS.repository, maxBytes: UPLOAD_LIMITS.repository };
    expect((await validateUpload(makeFile("a.pdf", "application/pdf", PDF, 40 * 1024 * 1024), policy)).ok).toBe(true);
    expect((await validateUpload(makeFile("a.pdf", "application/pdf", PDF, UPLOAD_LIMITS.repository + 1), policy)).ok).toBe(false);
  });

  it("OOXML (zip) ба хуучин Office (OLE2), видео (ftyp) таних", async () => {
    const docx = makeFile("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP);
    expect((await validateUpload(docx, { types: UPLOAD_PRESETS.announcement })).ok).toBe(true);
    expect((await validateUpload(makeFile("a.doc", "application/msword", OLE2), { types: UPLOAD_PRESETS.announcement })).ok).toBe(true);
    expect((await validateUpload(makeFile("a.doc", "application/msword", ZIP), { types: UPLOAD_PRESETS.announcement })).ok).toBe(false);
    const mp4 = await validateUpload(makeFile("v.mp4", "video/mp4", MP4), { types: UPLOAD_PRESETS.feed, maxBytes: { video: UPLOAD_LIMITS.repository } });
    expect(mp4.ok && mp4.file.kind).toBe("video");
  });

  it("текст файл: NUL байттай бол татгалзана", async () => {
    const txt = Array.from(new TextEncoder().encode("name,value\n"));
    expect((await validateUpload(makeFile("a.csv", "text/csv", txt), { types: UPLOAD_PRESETS.repository })).ok).toBe(true);
    expect((await validateUpload(makeFile("a.txt", "text/plain", [0x4d, 0x5a, 0x00, 0x00]), { types: UPLOAD_PRESETS.repository })).ok).toBe(false);
  });
});

describe("sanitizeDisplayName / fileExtension / mimeForStoredExtension", () => {
  it("зам, удирдлагын тэмдэгт хасна", () => {
    expect(sanitizeDisplayName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeDisplayName("C:\\x\\a<b>.pdf")).toBe("a_b_.pdf");
    expect(sanitizeDisplayName("a\u0000b\n.pdf")).toBe("ab.pdf");
    expect(sanitizeDisplayName("")).toBe("file");
    expect(sanitizeDisplayName("x".repeat(300))).toHaveLength(200);
  });
  it("өргөтгөл", () => {
    expect(fileExtension("a.b.PDF")).toBe("pdf");
    expect(fileExtension(".hidden")).toBe("");
    expect(fileExtension("noext")).toBe("");
  });
  it("хадгалсан өргөтгөлөөс MIME; үл мэдэгдэх → octet-stream", () => {
    expect(mimeForStoredExtension("jpeg")).toBe("image/jpeg");
    expect(mimeForStoredExtension("html")).toBe("application/octet-stream");
  });
});
