import { describe, it, expect } from "vitest";
import { calcNightHours } from "./night-hours";

describe("calcNightHours — давхар тооцоогүй эсэхийг баталгаажуулна", () => {
  it("өдрийн ээлж 08:00–17:00 → 0ц", () => {
    expect(calcNightHours("08:00", "17:00")).toBe(0);
  });

  it("бүтэн шөнийн ээлж 22:00–06:00 → 8ц", () => {
    expect(calcNightHours("22:00", "06:00")).toBe(8);
  });

  it("24 цагийн ээлж 08:00–08:00 → 8ц (давхар тооцохгүй)", () => {
    expect(calcNightHours("08:00", "08:00")).toBe(8);
  });

  it("хагас шөнийн ээлж 22:00–02:00 → 4ц", () => {
    expect(calcNightHours("22:00", "02:00")).toBe(4);
  });

  it("өдрийн цонх 06:00–22:00 → 0ц", () => {
    expect(calcNightHours("06:00", "22:00")).toBe(0);
  });

  it("оройн ээлж 18:00–23:00 → 1ц", () => {
    expect(calcNightHours("18:00", "23:00")).toBe(1);
  });

  it("шөнийн эхлэл 00:00–08:00 → 6ц", () => {
    expect(calcNightHours("00:00", "08:00")).toBe(6);
  });

  it("шөнийн ээлж 20:00–08:00 → 8ц", () => {
    expect(calcNightHours("20:00", "08:00")).toBe(8);
  });

  it("24ц ээлж 22:00–22:00 → 8ц", () => {
    expect(calcNightHours("22:00", "22:00")).toBe(8);
  });

  it("шөнийн дунд 23:00–05:00 → 6ц", () => {
    expect(calcNightHours("23:00", "05:00")).toBe(6);
  });

  it("HH:MM:SS форматтай (PostgreSQL time) зөв тооцоолно", () => {
    expect(calcNightHours("08:00:00", "17:00:00")).toBe(0);
    expect(calcNightHours("22:00:00", "06:00:00")).toBe(8);
  });

  it("шөнийн ээлж нарийн: 21:00–07:00 → 8ц (22:00–06:00 бүрэн давхцаж байгаа тул)", () => {
    expect(calcNightHours("21:00", "07:00")).toBe(8);
  });

  it("шөнийн ээлж нарийн: 00:00–04:00 → 4ц", () => {
    expect(calcNightHours("00:00", "04:00")).toBe(4);
  });

  it("яг 22:00 дуусдаг ээлж → 0ц шөнийн (22:00 цонх хаалтаас өмнө дуусдаг тул)", () => {
    // 06:00–22:00: end=22:00=1320, window [1320,1440]: max(360,1320)=1320, min(1320,1440)=1320 → 0
    expect(calcNightHours("06:00", "22:00")).toBe(0);
  });
});
