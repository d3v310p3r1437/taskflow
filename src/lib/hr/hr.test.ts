import { describe, it, expect } from "vitest";
import { isPrimarySubtype, coverLabel, substituteLabel } from "./appointment-subtype";
import { calcHeadcount } from "./headcount";
import { calcAge, retirementAgeMonths, retirementDate, retirementStatus, yearsBefore } from "./retirement";

describe("томилгооны төрөл (Q-37)", () => {
  it("Q-37: undsen/geree/turshilt/хоосон = үндсэн", () => {
    for (const s of ["undsen", "geree", "turshilt", null, undefined, ""]) expect(isPrimarySubtype(s)).toBe(true);
  });
  it("Q-37: havsran, tur_orlon = хоёрдогч", () => {
    expect(isPrimarySubtype("havsran")).toBe(false);
    expect(isPrimarySubtype("tur_orlon")).toBe(false);
  });
  it("HR-009 · Q-37: hunii_oron_tur нь шинэ ажилтны үндсэн томилгоо", () => {
    expect(isPrimarySubtype("hunii_oron_tur")).toBe(true);
  });
});

describe("орлох шошго (U-13 / Q-37 / Q-38)", () => {
  it("HR-007: зөвхөн tur_orlon/hunii_oron_tur «оронд», havsran тусдаа шошго", () => {
    expect(coverLabel("tur_orlon", "Б.Бат")).toBe("Б.Бат-ийн оронд");
    expect(coverLabel("hunii_oron_tur", "Б.Бат")).toBe("Б.Бат-ийн оронд (түр)");
    expect(coverLabel("havsran", "Б.Бат")).toBe("Б.Бат-ийн ажлыг хавсран");
    expect(coverLabel("undsen", "Б.Бат")).toBeNull();
    expect(coverLabel("tur_orlon", null)).toBeNull();
  });
  it("HR-009 · Q-38: чөлөөтэй хүний мөрөнд «Орлогч: … (төрөл)»", () => {
    expect(substituteLabel("tur_orlon", "Д.Дорж")).toBe("Орлогч: Д.Дорж (түр орлон)");
    expect(substituteLabel("havsran", "Д.Дорж")).toBe("Орлогч: Д.Дорж (хавсран)");
    expect(substituteLabel("hunii_oron_tur", "Д.Дорж")).toBe("Орлогч: Д.Дорж (хүний оронд түр)");
    expect(substituteLabel(null, "")).toBeNull();
  });
});

describe("ажилтны тоо (Q-13/Q-39)", () => {
  const rows = [
    { profileStatus: "active", cnt: 5 },
    { profileStatus: "on_leave", cnt: 2 },
    { profileStatus: "archive", cnt: 3 },
  ];
  it("Q-39: active ба on_leave тусдаа тоологдоно", () => {
    const h = calcHeadcount(rows);
    expect(h.activeEmployees).toBe(5);
    expect(h.onLeaveEmployees).toBe(2);
  });
  it("HR-013 · Q-13: Нийт = архив биш (чөлөөтэй орно)", () => {
    expect(calcHeadcount(rows).totalEmployees).toBe(7);
  });
  it("HR-010 · Q-13: архивын тоо DB-ийн 'archive' статусаар тоологдоно", () => {
    expect(calcHeadcount(rows).archivedEmployees).toBe(3);
  });
});

describe("тэтгэвэр (Q-56, НДТХ 5)", () => {
  it("Q-56: нас төрсөн өдрөөр бүтэн нас тооцно", () => {
    expect(calcAge("1990-06-15", "2026-06-14")).toBe(35);
    expect(calcAge("1990-06-15", "2026-06-15")).toBe(36);
  });
  it("HR-012: эр 1957 хүртэл 60, 1958-аас жил бүр +3 сар, 1977+ 65", () => {
    expect(retirementAgeMonths("male", 1957)).toBe(60 * 12);
    expect(retirementAgeMonths("male", 1958)).toBe(60 * 12 + 3);
    expect(retirementAgeMonths("male", 1966)).toBe(62 * 12 + 3);
    expect(retirementAgeMonths("male", 1977)).toBe(65 * 12);
    expect(retirementAgeMonths("male", 1990)).toBe(65 * 12);
  });
  it("HR-012: эм 1962 хүртэл 55, 1963-аас жил бүр +3 сар, 2002+ 65", () => {
    expect(retirementAgeMonths("female", 1962)).toBe(55 * 12);
    expect(retirementAgeMonths("female", 1963)).toBe(55 * 12 + 3);
    expect(retirementAgeMonths("female", 1970)).toBe(57 * 12);
    expect(retirementAgeMonths("female", 2002)).toBe(65 * 12);
    expect(retirementAgeMonths("other", 1970)).toBeNull();
  });
  it("HR-012: тэтгэвэрт гарах огноо (сарын сүүлийг хавчина)", () => {
    expect(retirementDate("female", "1970-03-10")).toBe("2027-03-10");   // 57y
    expect(retirementDate("male", "1966-11-30")).toBe("2029-02-28");     // 62y3m → Feb end
  });
  it("Q-56: дөхсөн (2 жилийн дотор) ба хүрсэн/хэтэрсэн ангилал", () => {
    expect(retirementStatus("female", "1970-03-10", "2026-11-17")).toEqual({ status: "approaching", date: "2027-03-10", basis: "general" });
    expect(retirementStatus("female", "1968-01-01", "2026-11-17")?.status).toBe("reached");   // 56y3m → 2024-04-01
    expect(retirementStatus("male", "1980-01-01", "2026-11-17")).toBeNull();
    expect(retirementStatus("male", "1961-11-17", "2026-11-17")?.status).toBe("reached");     // 61y → exactly today
  });
  it("yearsBefore", () => {
    expect(yearsBefore("2026-11-05", 2)).toBe("2024-11-05");
  });
});

describe("ажилтны тоо — is_active (Q-13)", () => {
  it("HR-013 · идэвхгүй хэрэглэгч Нийт/Идэвхтэйд орохгүй, архив тусдаа", () => {
    const h = calcHeadcount([
      { profileStatus: "active", isActive: true, cnt: 4 },
      { profileStatus: "active", isActive: false, cnt: 1 },
      { profileStatus: "on_leave", isActive: true, cnt: 2 },
      { profileStatus: "archive", isActive: false, cnt: 3 },
    ]);
    expect(h).toEqual({ totalEmployees: 6, activeEmployees: 4, onLeaveEmployees: 2, archivedEmployees: 3 });
  });
});
