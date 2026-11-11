import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import {
  sanitizeRepositoryFileName, checkUploadExtension, canModifyRepositoryItem, resolveHrStorageFolder,
} from "./rules";

describe("sanitizeRepositoryFileName", () => {
  it("энгийн нэр хэвээр, кирилл/зай хадгална", () => {
    expect(sanitizeRepositoryFileName("report.pdf")).toBe("report.pdf");
    expect(sanitizeRepositoryFileName("Тайлан 2026.xlsx")).toBe("Тайлан 2026.xlsx");
  });
  it("зам тусгаарлагч, '..' хасна (path traversal)", () => {
    expect(sanitizeRepositoryFileName("../../etc/passwd")).toBe("etcpasswd");
    expect(sanitizeRepositoryFileName("..\\..\\win.ini")).toBe("win.ini");
  });
  it("аюултай тэмдэгтийг '_' болгоно", () => {
    expect(sanitizeRepositoryFileName("a<b>c?.txt")).toBe("a_b_c_.txt");
  });
  it("хоосон нэр → 'file'", () => {
    expect(sanitizeRepositoryFileName("")).toBe("file");
    expect(sanitizeRepositoryFileName("..")).toBe("file");
    expect(sanitizeRepositoryFileName("/")).toBe("file");
  });
});

describe("checkUploadExtension", () => {
  it("Q-33: html/svg/script/exe өргөтгөлийг хориглоно (том жижиг үсэг үл ялгана)", () => {
    expect(checkUploadExtension("x.html")).toBe('".html" өргөтгөлтэй файл хуулах боломжгүй.');
    expect(checkUploadExtension("x.SVG")).toBe('".svg" өргөтгөлтэй файл хуулах боломжгүй.');
    expect(checkUploadExtension("setup.exe")).not.toBeNull();
    expect(checkUploadExtension("a.b.js")).not.toBeNull();
  });
  it("баримт/зураг зөвшөөрнө; өргөтгөлгүй зөвшөөрнө", () => {
    for (const n of ["a.pdf", "b.docx", "c.png", "d.xlsx", "noext"]) {
      expect(checkUploadExtension(n)).toBeNull();
    }
  });
});

describe("canModifyRepositoryItem", () => {
  it("Q-27: эзэмшигч (үүсгэгч) засна/устгана", () => {
    expect(canModifyRepositoryItem({ ownerId: "u1", sessionUserId: "u1" })).toBe(true);
  });
  it("үүсгэгч биш энгийн хэрэглэгч засахгүй", () => {
    expect(canModifyRepositoryItem({ ownerId: "u1", sessionUserId: "u2" })).toBe(false);
  });
  it("эзэмшигчгүй (өнчин) зүйлийг энгийн хэрэглэгч засахгүй", () => {
    expect(canModifyRepositoryItem({ ownerId: null, sessionUserId: "u2" })).toBe(false);
  });
});

describe("resolveHrStorageFolder", () => {
  it("энгийн хэрэглэгч: `${orgId}/${folder}` угтвартай", () => {
    expect(resolveHrStorageFolder(false, "org-1", "hr/docs")).toBe("org-1/hr/docs");
  });
  it("super-admin: хавтасыг хэвээр", () => {
    expect(resolveHrStorageFolder(true, null, "hr/docs")).toBe("hr/docs");
  });
  knownBug("PLAT-001", "клиентээс орсон folder замын traversal хийж өөр байгууллагын хавтас руу бичиж болохгүй", () => {
    const out = resolveHrStorageFolder(false, "org-1", "../org-2/hr");
    expect(out).not.toContain("..");
    expect(out.startsWith("org-1/")).toBe(true);
  });
});
