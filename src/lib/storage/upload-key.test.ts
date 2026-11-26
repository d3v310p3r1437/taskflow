import { describe, expect, it } from "vitest";
import { parseUploadKey, parseUploadUrl, uploadUrlsInText } from "./upload-key";

const ORG = "11111111-2222-4333-8444-555555555555";
const F = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("parseUploadKey", () => {
  it("module-first keys", () => {
    expect(parseUploadKey(`chat/${ORG}/${F}.png`)).toEqual({ key: `chat/${ORG}/${F}.png`, module: "chat", orgId: ORG });
    expect(parseUploadKey(`service-requests/${ORG}/attachments/${F}.pdf`)?.module).toBe("service-requests");
    expect(parseUploadKey(`repository/${ORG.toUpperCase()}/${F}.pdf`)?.orgId).toBe(ORG);
  });

  it("org-first HR keys", () => {
    expect(parseUploadKey(`${ORG}/hr-docs/${F}.pdf`)).toMatchObject({ module: "hr-docs", orgId: ORG });
    expect(parseUploadKey(`${ORG}/employee-photos/${F}.jpg`)).toMatchObject({ module: "employee-photos" });
  });

  it("rejects untracked / malformed keys", () => {
    for (const k of [null, "", `avatars/${F}.png`, `logos/${F}.png`, `chat/${F}.png`, `chat/not-a-uuid/${F}.png`,
      `${ORG}/other/${F}.png`, `chat/${ORG}/../x.png`, `unknown/${ORG}/${F}.png`, `hr-docs/${ORG}/${F}.pdf`]) {
      expect(parseUploadKey(k)).toBeNull();
    }
  });
});

describe("parseUploadUrl / uploadUrlsInText", () => {
  it("parses /uploads/ URLs only", () => {
    expect(parseUploadUrl(`/uploads/letters/${ORG}/${F}.png`)?.module).toBe("letters");
    expect(parseUploadUrl(`https://x.test/uploads/letters/${ORG}/${F}.png`)).toBeNull();
    expect(parseUploadUrl(`/uploads/letters/${ORG}/../../etc`)).toBeNull();
  });

  it("finds every tracked URL in rich text, once", () => {
    const a = `/uploads/letters/${ORG}/${F}.png`;
    const b = `/uploads/${ORG}/hr-docs/${F}.pdf`;
    const html = `<p><img src="${a}"> see ${b}. <img src="${a}"><img src="/uploads/avatars/${F}.png"></p>`;
    expect(uploadUrlsInText(html).sort()).toEqual([a, b].sort());
    expect(uploadUrlsInText(null)).toEqual([]);
  });
});
