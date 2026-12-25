import { describe, it, expect } from "vitest";
import { classifyUploadPath, isInlineImageMime } from "./upload-access";
import { normalizeUploadSegments } from "./paths";

const ORG  = "11111111-1111-4111-8111-111111111111";
const FILE = "33333333-3333-4333-8333-333333333333";

/** Маршрутын дарааллыг дуурайна: хэвшүүлэх → бодлого. */
function classify(segments: string[]) {
  const n = normalizeUploadSegments(segments);
  return n ? classifyUploadPath(n.policySegments) : null;
}

describe("classifyUploadPath (FILE-005/REQ-002)", () => {
  it("хүсэлтийн хавсралт — үсгийн хэлбэрээс үл хамааран хориглоно", () => {
    for (const s of ["attachments", "Attachments", "ATTACHMENTS"]) {
      expect(classify(["service-requests", ORG, s, `${FILE}.pdf`])).toEqual({ allow: false, reason: "service-request-attachment" });
      expect(classify(["Service-Requests", ORG, s, `${FILE}.pdf`])).toEqual({ allow: false, reason: "service-request-attachment" });
    }
  });
  it("'.' / '%2F' (decode-лагдсан '/') тойрох оролдлого хэвшүүлэх шатанд унана", () => {
    expect(classify(["service-requests", ORG, ".", "attachments", `${FILE}.pdf`])).toBeNull();
    expect(classify(["service-requests", ORG, `attachments/${FILE}.pdf`])).toBeNull();
    expect(classify(["service-requests", `${ORG}/attachments`, `${FILE}.pdf`])).toBeNull();
  });
  it("хүсэлтийн зураг зөвшөөрөгдөнө (байгууллагын шалгалттай)", () => {
    expect(classify(["service-requests", ORG, "images", `${FILE}.png`]))
      .toEqual({ allow: true, fileOrgId: ORG, requireHrRead: false, isChat: false });
  });
  it("hr-docs нь hr:read шаардана — 'HR-DOCS' ч мөн", () => {
    for (const s of ["hr-docs", "HR-Docs"]) {
      expect(classify([ORG, s, `${FILE}.pdf`])).toMatchObject({ allow: true, requireHrRead: true });
    }
    expect(classify([ORG, "employee-photos", `${FILE}.jpg`])).toMatchObject({ allow: true, requireHrRead: false });
  });
  it("chat — 'Chat' ч гишүүнчлэлийн шалгалтад орно", () => {
    expect(classify(["Chat", ORG, `${FILE}.pdf`])).toMatchObject({ allow: true, isChat: true });
  });
  it("orgId хэвийн жижиг үсэгт", () => {
    expect(classify(["tasks", ORG.toUpperCase(), `${FILE}.pdf`])).toMatchObject({ allow: true, fileOrgId: ORG });
  });
  it("томилолтын хавсралт шууд замаар хэзээ ч нээгдэхгүй (MP-17)", () => {
    for (const s of ["trips", "Trips"]) expect(classify([s, ORG, `${FILE}.pdf`])).toEqual({ allow: false, reason: "trip-attachment" });
  });
  it("журмын файл шууд замаар хэзээ ч нээгдэхгүй (MP-18)", () => {
    for (const s of ["policies", "Policies"]) expect(classify([s, ORG, `${FILE}.pdf`])).toEqual({ allow: false, reason: "policy-file" });
  });
  it("өргөдлийн хавсралт шууд замаар хэзээ ч нээгдэхгүй (MP-19)", () => {
    for (const s of ["petitions", "Petitions"]) expect(classify([s, ORG, `${FILE}.pdf`])).toEqual({ allow: false, reason: "petition-attachment" });
  });
  it("зөрчил, ослын зураг шууд замаар хэзээ ч нээгдэхгүй (MP-22)", () => {
    for (const s of ["safety", "Safety"]) expect(classify([s, ORG, `${FILE}.jpg`])).toEqual({ allow: false, reason: "safety-photo" });
  });
  it("repository / orgId-гүй / үл мэдэгдэх угтвар → татгалзана", () => {
    expect(classify(["Repository", ORG, `${FILE}.pdf`])).toEqual({ allow: false, reason: "repository" });
    expect(classify(["tasks", `${FILE}.pdf`])).toEqual({ allow: false, reason: "no-org" });
    expect(classify(["avatars", `${FILE}.png`])).toEqual({ allow: false, reason: "unknown" });
  });
});

describe("isInlineImageMime", () => {
  it("зөвхөн растер зураг inline", () => {
    expect(isInlineImageMime("image/png")).toBe(true);
    for (const m of ["application/pdf", "text/plain", "image/svg+xml", "application/octet-stream", "video/mp4"]) {
      expect(isInlineImageMime(m)).toBe(false);
    }
  });
});
