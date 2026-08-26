import { describe, it, expect } from "vitest";
import {
  calcLeaveEntitlement,
  countWorkDays,
  addWorkDays,
  disabilityOverlapsYear,
} from "./leave-entitlement";

// ── calcLeaveEntitlement ─────────────────────────────────────────────────────
// Хөдөлмөрийн тухай хууль 99 дүгээр зүйл: суурь 15 (хөгжлийн бэрхшээлтэй 20)
// + жилийн ангиллаар нэмэгдэл + гар нэмэлт

describe("calcLeaveEntitlement", () => {
  describe("0–5 жил: нэмэгдэлгүй", () => {
    it("0 жил, normal", () => expect(calcLeaveEntitlement(0, "normal", false, 0)).toBe(15));
    it("5 жил, normal", () => expect(calcLeaveEntitlement(5, "normal", false, 0)).toBe(15));
    it("5 жил, harmful", () => expect(calcLeaveEntitlement(5, "harmful", false, 0)).toBe(15));
  });

  describe("6–10 жил: normal +3, harmful +5", () => {
    it("6 жил, normal → 18",  () => expect(calcLeaveEntitlement(6,  "normal",  false, 0)).toBe(18));
    it("10 жил, normal → 18", () => expect(calcLeaveEntitlement(10, "normal",  false, 0)).toBe(18));
    it("6 жил, harmful → 20", () => expect(calcLeaveEntitlement(6,  "harmful", false, 0)).toBe(20));
    it("10 жил, harmful → 20",() => expect(calcLeaveEntitlement(10, "harmful", false, 0)).toBe(20));
  });

  describe("11–15 жил: normal +5, harmful +7", () => {
    it("11 жил, normal → 20",  () => expect(calcLeaveEntitlement(11, "normal",  false, 0)).toBe(20));
    it("15 жил, normal → 20",  () => expect(calcLeaveEntitlement(15, "normal",  false, 0)).toBe(20));
    it("11 жил, harmful → 22", () => expect(calcLeaveEntitlement(11, "harmful", false, 0)).toBe(22));
    it("15 жил, harmful → 22", () => expect(calcLeaveEntitlement(15, "harmful", false, 0)).toBe(22));
  });

  describe("16–20 жил: normal +7, harmful +9", () => {
    it("16 жил, normal → 22",  () => expect(calcLeaveEntitlement(16, "normal",  false, 0)).toBe(22));
    it("20 жил, normal → 22",  () => expect(calcLeaveEntitlement(20, "normal",  false, 0)).toBe(22));
    it("16 жил, harmful → 24", () => expect(calcLeaveEntitlement(16, "harmful", false, 0)).toBe(24));
    it("20 жил, harmful → 24", () => expect(calcLeaveEntitlement(20, "harmful", false, 0)).toBe(24));
  });

  describe("21–25 жил: normal +9, harmful +12", () => {
    it("21 жил, normal → 24",  () => expect(calcLeaveEntitlement(21, "normal",  false, 0)).toBe(24));
    it("25 жил, normal → 24",  () => expect(calcLeaveEntitlement(25, "normal",  false, 0)).toBe(24));
    it("21 жил, harmful → 27", () => expect(calcLeaveEntitlement(21, "harmful", false, 0)).toBe(27));
    it("25 жил, harmful → 27", () => expect(calcLeaveEntitlement(25, "harmful", false, 0)).toBe(27));
  });

  describe("26–31 жил: normal +11, harmful +15", () => {
    it("26 жил, normal → 26",  () => expect(calcLeaveEntitlement(26, "normal",  false, 0)).toBe(26));
    it("31 жил, normal → 26",  () => expect(calcLeaveEntitlement(31, "normal",  false, 0)).toBe(26));
    it("26 жил, harmful → 30", () => expect(calcLeaveEntitlement(26, "harmful", false, 0)).toBe(30));
    it("31 жил, harmful → 30", () => expect(calcLeaveEntitlement(31, "harmful", false, 0)).toBe(30));
  });

  describe("32+ жил: normal +14 → 29, harmful +18 → 33", () => {
    it("32 жил, normal → 29",  () => expect(calcLeaveEntitlement(32, "normal",  false, 0)).toBe(29));
    it("50 жил, normal → 29",  () => expect(calcLeaveEntitlement(50, "normal",  false, 0)).toBe(29));
    it("32 жил, harmful → 33", () => expect(calcLeaveEntitlement(32, "harmful", false, 0)).toBe(33));
    it("50 жил, harmful → 33", () => expect(calcLeaveEntitlement(50, "harmful", false, 0)).toBe(33));
  });

  describe("хөгжлийн бэрхшээлтэй: суурь 20", () => {
    it("0 жил → 20",            () => expect(calcLeaveEntitlement(0,  "normal",  true, 0)).toBe(20));
    it("6 жил, normal → 23",    () => expect(calcLeaveEntitlement(6,  "normal",  true, 0)).toBe(23));
    it("32 жил, harmful → 38",  () => expect(calcLeaveEntitlement(32, "harmful", true, 0)).toBe(38));
  });

  describe("гар нэмэлт (manualExtra)", () => {
    it("0 жил + 3 нэмэлт → 18",       () => expect(calcLeaveEntitlement(0, "normal", false, 3)).toBe(18));
    it("6 жил, normal + 5 нэмэлт → 23", () => expect(calcLeaveEntitlement(6, "normal", false, 5)).toBe(23));
    it("нэмэлт 0 тул ямар ч нөлөөгүй", () => expect(calcLeaveEntitlement(10, "harmful", true, 0)).toBe(25));
  });

  describe("хил заагийн утгууд", () => {
    it("5→6 жил шилжилт: normal 15→18",  () => {
      expect(calcLeaveEntitlement(5, "normal", false, 0)).toBe(15);
      expect(calcLeaveEntitlement(6, "normal", false, 0)).toBe(18);
    });
    it("10→11 жил шилжилт: normal 18→20", () => {
      expect(calcLeaveEntitlement(10, "normal", false, 0)).toBe(18);
      expect(calcLeaveEntitlement(11, "normal", false, 0)).toBe(20);
    });
    it("31→32 жил шилжилт: normal 26→29", () => {
      expect(calcLeaveEntitlement(31, "normal", false, 0)).toBe(26);
      expect(calcLeaveEntitlement(32, "normal", false, 0)).toBe(29);
    });
  });
});

// ── disabilityOverlapsYear ───────────────────────────────────────────────────
// Хөдөлмөрийн чадвар алдалтын бичлэг тухайн жилтэй давхцаж байгаа эсэх.
// Бүлэг B (getYearlyLeaveStats)-ийн cross-year/зааг/NULL edge case-уудтай тууштай.

describe("disabilityOverlapsYear", () => {
  describe("бүтэн жилийг хамарсан бичлэг", () => {
    it("жилийн дунд эхэлж дунд дуусах", () =>
      expect(disabilityOverlapsYear("2026-03-01", "2026-08-01", 2026)).toBe(true));
    it("жилийг бүтэн хамарсан", () =>
      expect(disabilityOverlapsYear("2025-01-01", "2027-12-31", 2026)).toBe(true));
  });

  describe("он дамнасан бичлэг", () => {
    // start=2025-12-15, end=2026-02-10, year=2026 → true
    it("өмнөх 12 сард эхэлж 2026 оны 2 сард дуусах → 2026-д true", () =>
      expect(disabilityOverlapsYear("2025-12-15", "2026-02-10", 2026)).toBe(true));
    it("мөн ижил бичлэг 2025-д ч true (эхэлсэн жил)", () =>
      expect(disabilityOverlapsYear("2025-12-15", "2026-02-10", 2025)).toBe(true));
    it("2026 оны эцэст эхэлж 2027-д үргэлжлэх → 2027-д true", () =>
      expect(disabilityOverlapsYear("2026-11-01", "2027-03-01", 2027)).toBe(true));
  });

  describe("NULL end_date (тодорхойгүй хугацаа)", () => {
    it("аль ч ирээдүйн жилд true", () => {
      expect(disabilityOverlapsYear("2024-06-01", null, 2026)).toBe(true);
      expect(disabilityOverlapsYear("2024-06-01", null, 2099)).toBe(true);
    });
    it("эхлэхээс өмнөх жилд false", () =>
      expect(disabilityOverlapsYear("2026-06-01", null, 2025)).toBe(false));
    it("эхэлсэн яг тэр жилд true", () =>
      expect(disabilityOverlapsYear("2026-06-01", null, 2026)).toBe(true));
  });

  describe("яг зааг өдрүүд", () => {
    it("start = жилийн эхний өдөр → true", () =>
      expect(disabilityOverlapsYear("2026-01-01", "2026-01-01", 2026)).toBe(true));
    it("end = жилийн сүүлийн өдөр → true", () =>
      expect(disabilityOverlapsYear("2026-12-31", "2026-12-31", 2026)).toBe(true));
    it("end = өмнөх жилийн 12-31, year=2026 → false", () =>
      expect(disabilityOverlapsYear("2025-01-01", "2025-12-31", 2026)).toBe(false));
    it("start = дараа жилийн 01-01, year=2026 → false", () =>
      expect(disabilityOverlapsYear("2027-01-01", null, 2026)).toBe(false));
    it("end яг жилийн эхэнд (2026-01-01), өмнөх жилээс эхэлсэн → true", () =>
      expect(disabilityOverlapsYear("2025-11-01", "2026-01-01", 2026)).toBe(true));
    it("end = 2025-12-31 өмнөх өдөр, year=2026 → false зааг", () =>
      expect(disabilityOverlapsYear("2025-11-01", "2025-12-31", 2026)).toBe(false));
  });
});

// ── countWorkDays ────────────────────────────────────────────────────────────
// 2026-06-22 = Даваа, 2026-06-20 = Бямба (баталгаажсан)

describe("countWorkDays", () => {
  it("Да–Пү (5 ажлын өдөр)", () => {
    expect(countWorkDays(new Date(2026, 5, 22), new Date(2026, 5, 26))).toBe(5);
  });

  it("нэг ажлын өдөр", () => {
    const d = new Date(2026, 5, 22); // Даваа
    expect(countWorkDays(d, d)).toBe(1);
  });

  it("Бямба нэг өдөр → 0", () => {
    const sat = new Date(2026, 5, 20);
    expect(countWorkDays(sat, sat)).toBe(0);
  });

  it("Ня нэг өдөр → 0", () => {
    const sun = new Date(2026, 5, 21);
    expect(countWorkDays(sun, sun)).toBe(0);
  });

  it("Да–Да+7: бямба/ня 2 өдөр хасагдана → 6", () => {
    expect(countWorkDays(new Date(2026, 5, 22), new Date(2026, 5, 29))).toBe(6);
  });

  it("баяр ажлын өдөр хасагдана", () => {
    const holidays = new Set(["2026-06-22"]); // Даваа = баяр
    expect(countWorkDays(new Date(2026, 5, 22), new Date(2026, 5, 26), holidays)).toBe(4);
  });

  it("баяр + бямба/ня хоёулаа хасагдана", () => {
    // Да–Ня(6/28): Да-Пү=5 ажлын өдөр; Пү баяр → 4, Бямба/Ня → 0 нэмэлт
    const holidays = new Set(["2026-06-26"]); // Пү = баяр
    expect(countWorkDays(new Date(2026, 5, 22), new Date(2026, 5, 28), holidays)).toBe(4);
  });

  it("баяр бямба-д унасан → ажлын өдрийн тоо өөрчлөгдөхгүй", () => {
    const holidays = new Set(["2026-06-20"]); // Бямба = баяр (аль хэдийн 0)
    expect(countWorkDays(new Date(2026, 5, 22), new Date(2026, 5, 26), holidays)).toBe(5);
  });
});

// ── addWorkDays ──────────────────────────────────────────────────────────────

describe("addWorkDays", () => {
  it("n=0: тухайн өдрийг буцаана", () => {
    const d = new Date(2026, 5, 22);
    const r = addWorkDays(d, 0);
    expect(r.getFullYear()).toBe(2026);
    expect(r.getMonth()).toBe(5);
    expect(r.getDate()).toBe(22);
  });

  it("n=1 ажлын өдрөөс: тухайн өдрийг буцаана (эхний өдөр тоологдоно)", () => {
    const mon = new Date(2026, 5, 22); // Даваа
    const r = addWorkDays(mon, 1);
    expect(r.getDate()).toBe(22);
  });

  it("n=5 Да-аас: Пү-д дуусна", () => {
    const r = addWorkDays(new Date(2026, 5, 22), 5);
    expect(r.getDate()).toBe(26); // Пү 6/26
  });

  it("n=1 Бямба-аас: Даваа руу шилжинэ", () => {
    const sat = new Date(2026, 5, 20); // Бямба
    const r = addWorkDays(sat, 1);
    expect(r.getDate()).toBe(22); // Даваа 6/22
  });

  it("n=3 Пү-аас: Бямба/Ня алгасаж Мягмар-д дуусна", () => {
    // Пү 6/25 = 1-р өдөр, Пү 6/26 = 2-р өдөр — wait 6/25 is Thu, 6/26 is Fri
    // Пү(1), Пү(2), Бямба/Ня алгасаж Да(3) → 6/29 Даваа
    const thu = new Date(2026, 5, 25); // Пү 6/25
    const r = addWorkDays(thu, 3);
    expect(r.getDate()).toBe(29); // Даваа 6/29
  });

  it("баяр алгасна", () => {
    const holidays = new Set(["2026-06-23"]); // Мяг = баяр
    // Да(1=6/22), Мяг алгасаж, Лха(2=6/24)
    const r = addWorkDays(new Date(2026, 5, 22), 2, holidays);
    expect(r.getDate()).toBe(24); // Лха 6/24
  });

  it("удаан амралт (10 ажлын өдөр)", () => {
    // Да 6/22 → 10 ажлын өдөр: Да–Пү(5) + Да–Пү(5) = 6/22–7/3
    const r = addWorkDays(new Date(2026, 5, 22), 10);
    // Да(1)Мяг(2)Лха(3)Пү(4)Пү(5) 6/22-26; Да(6)Мяг(7)Лха(8)Пү(9)Пү(10) 6/29-7/3
    expect(r.getFullYear()).toBe(2026);
    expect(r.getMonth()).toBe(6); // 7 дугаар сар (0-indexed=6)
    expect(r.getDate()).toBe(3);
  });
});
