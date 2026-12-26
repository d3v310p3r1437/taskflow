import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { isAllowedWhileGated, type GateScope } from "./action-gate";

const s = (...x: GateScope[]) => new Set<GateScope>(x);

describe("AUTH-009 action gate", () => {
  it("чөлөөтэй: зөвхөн self (профайл, мэдэгдэл, нууц үг, чат, өдрийн мэдээ)", () => {
    expect(isAllowedWhileGated("leave", s("self"))).toBe(true);
    expect(isAllowedWhileGated("leave", s("quiz"))).toBe(false);
    expect(isAllowedWhileGated("leave", s())).toBe(false);
  });
  it("заавал тест: self + quiz (тест өгөх/дадлага/live)", () => {
    expect(isAllowedWhileGated("compliance", s("self"))).toBe(true);
    expect(isAllowedWhileGated("compliance", s("quiz"))).toBe(true);
    expect(isAllowedWhileGated("compliance", s())).toBe(false);
  });

  it("allowWhileGated зөвхөн батлагдсан файлуудад (жагсаалт тэлэхэд хянагдана)", () => {
    const ALLOWED_FILES = new Set([
      "my-profile.ts", "my-badges.ts", "employee-change-requests.ts", "change-password.ts",
      "notifications.ts", "push.ts", "daily-briefing.ts", "chat.ts", "chat-group.ts", "chat-upload.ts",
      "quiz-take.ts", "quiz-practice.ts", "quiz-live.ts",
    ]);
    const dir = path.join(process.cwd(), "src/server/actions");
    const users = fs.readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && /\ballowWhileGated\(/.test(fs.readFileSync(path.join(dir, f), "utf8")));
    expect(users.filter((f) => !ALLOWED_FILES.has(f))).toEqual([]);
    // the mark must be the first statement — before any await that could reach requireSession
    for (const f of users) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of src.matchAll(/allowWhileGated\("(\w+)"\)/g)) expect(["self", "quiz"]).toContain(m[1]);
      const lines = src.split(/\r?\n/);
      const late = lines.flatMap((l, i) => (/^\s*allowWhileGated\(/.test(l) && !/\{\s*$/.test(lines[i - 1] ?? "") ? [`${f}:${i + 1}`] : []));
      expect(late).toEqual([]);
    }
  });
});
