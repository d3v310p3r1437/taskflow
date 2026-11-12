import { describe, it, expect } from "vitest";
import path from "path";
import {
  assertSafeFolder, assertSafeExtension, resolveInside, storageKeyFromUrl, parseOwnedUploadUrl,
  normalizeUploadSegments, safeDownloadName,
} from "./paths";
import { UPLOAD_PRESETS } from "./validate-upload";

const ORG   = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FILE  = "33333333-3333-4333-8333-333333333333";

describe("assertSafeFolder (HR-001/PLAT-001)", () => {
  it("хүчинтэй хавтаснууд", () => {
    for (const f of ["avatars", `chat/${ORG}`, `${ORG}/hr-docs`, `service-requests/${ORG}/attachments`]) {
      expect(assertSafeFolder(f)).toBe(f);
    }
  });
  it("traversal / хоосон сегмент / тусгай тэмдэгт → алдаа", () => {
    for (const f of ["", "..", `${ORG}/../../public`, "a//b", "/abs", "a\\b", "a/./b", "a\0b", "a/b/c/d/e", ".hidden"]) {
      expect(() => assertSafeFolder(f), f).toThrow();
    }
  });
});

describe("assertSafeExtension", () => {
  it("зөвхөн жижиг латин/тоо 1–8", () => {
    expect(assertSafeExtension("pdf")).toBe("pdf");
    for (const e of ["", "PDF", "p/df", "html.", "a".repeat(9)]) expect(() => assertSafeExtension(e), e).toThrow();
  });
});

describe("resolveInside (QUIZ-006 unlink traversal)", () => {
  const base = path.resolve("/srv/private/uploads");
  it("baseDir доторх key", () => {
    expect(resolveInside(base, `quiz/${ORG}/${FILE}.png`)).toBe(path.join(base, "quiz", ORG, `${FILE}.png`));
  });
  it("гадагш гарах key → алдаа", () => {
    for (const k of ["../../x", "quiz/../../x", "/etc/passwd", "a\\..\\..\\x", "a\0", "", "."]) {
      expect(() => resolveInside(base, k), k).toThrow();
    }
  });
});

describe("storageKeyFromUrl", () => {
  it("/uploads/ угтвартай, traversal-гүй л", () => {
    expect(storageKeyFromUrl(`/uploads/${ORG}/hr-docs/${FILE}.pdf`)).toBe(`${ORG}/hr-docs/${FILE}.pdf`);
    for (const u of ["https://evil.example/x.png", "/uploads/../x", "/uploads//x", "/uploads/a\\b", null, ""]) {
      expect(storageKeyFromUrl(u), String(u)).toBeNull();
    }
  });
});

describe("parseOwnedUploadUrl (CHAT-001, FEED-002, REQ-005, ANN-002)", () => {
  const chat = { module: "chat", orgId: ORG, allowedTypes: UPLOAD_PRESETS.chat };
  it("энэ байгууллагын модулийн файл → key + серверийн mime", () => {
    expect(parseOwnedUploadUrl(`/uploads/chat/${ORG}/${FILE}.pdf`, chat))
      .toEqual({ key: `chat/${ORG}/${FILE}.pdf`, ext: "pdf", mime: "application/pdf", kind: "document" });
  });
  it("гадаад URL, өөр байгууллага, өөр модуль, traversal, UUID биш нэр → null", () => {
    for (const u of [
      "https://evil.example/a.png",
      `/uploads/chat/${OTHER}/${FILE}.pdf`,
      `/uploads/feed/${ORG}/${FILE}.png`,
      `/uploads/chat/${ORG}/../${OTHER}/${FILE}.pdf`,
      `/uploads/chat/${ORG}/report.pdf`,
      `/uploads/chat/${ORG}/${FILE}.html`,
      `/uploads/chat/${ORG}/${FILE}.pdf?x=1`,
      123,
      null,
    ]) {
      expect(parseOwnedUploadUrl(u, chat), String(u)).toBeNull();
    }
  });
  it("allowlist-д ороогүй төрөл → null (чатад mp4 орохгүй)", () => {
    expect(parseOwnedUploadUrl(`/uploads/chat/${ORG}/${FILE}.mp4`, chat)).toBeNull();
  });
  it("sub хавтас (хүсэлтийн хавсралт)", () => {
    const opts = { module: "service-requests", orgId: ORG, sub: "attachments", allowedTypes: UPLOAD_PRESETS.serviceRequestAttachment };
    expect(parseOwnedUploadUrl(`/uploads/service-requests/${ORG}/attachments/${FILE}.docx`, opts)?.key)
      .toBe(`service-requests/${ORG}/attachments/${FILE}.docx`);
    expect(parseOwnedUploadUrl(`/uploads/service-requests/${ORG}/images/${FILE}.png`, opts)).toBeNull();
  });
});

describe("normalizeUploadSegments (FILE-005/REQ-002 /uploads сегмент)", () => {
  it("rejects Windows 8.3 short names and reserved device names", () => {
    expect(normalizeUploadSegments(["service-requests", "org", "ATTACH~1", "x.pdf"])).toBeNull();
    expect(normalizeUploadSegments(["chat", "org", "NUL"])).toBeNull();
    expect(normalizeUploadSegments(["chat", "org", "com1.txt"])).toBeNull();
    expect(normalizeUploadSegments(["chat", "org", "console.png"])).not.toBeNull();
  });

  it("хэвийн замыг буцаана, policy нь жижиг үсэгтэй", () => {
    const r = normalizeUploadSegments(["Service-Requests", ORG, "Images", `${FILE}.PNG`]);
    expect(r?.key).toBe(`Service-Requests/${ORG}/Images/${FILE}.PNG`);
    expect(r?.policySegments).toEqual(["service-requests", ORG, "images", `${FILE}.png`]);
  });
  it("хоосон / . / .. / decode-лагдсан / \ / NUL / : / төгсгөлийн цэг-зай → null", () => {
    const bad: string[][] = [
      [], [""], ["service-requests", ORG, ".", "attachments", "x.pdf"],
      ["service-requests", ORG, "..", "x.pdf"], ["service-requests", `${ORG}/attachments`, "x.pdf"],
      ["a\b"], ["a\0b"], ["C:"], ["file.pdf:stream"], ["attachments.", "x"], ["attachments ", "x"],
      ["a", "", "b"], ["a\nb"],
    ];
    for (const s of bad) expect(normalizeUploadSegments(s), JSON.stringify(s)).toBeNull();
    expect(normalizeUploadSegments(null)).toBeNull();
  });
});

describe("safeDownloadName", () => {
  it("ASCII-аас бусдыг солиж, эхний цэгийг хасна", () => {
    expect(safeDownloadName(`${FILE}.pdf`)).toBe(`${FILE}.pdf`);
    expect(safeDownloadName('a"b;\r\nc.pdf')).toBe("a_b___c.pdf");
    expect(safeDownloadName("...")).toBe("file");
  });
});
