import { describe, it, expect } from "vitest";
import { isPrimarySubtype, coverLabel, substituteLabel } from "./appointment-subtype";
import { calcHeadcount } from "./headcount";
import { calcAge, threshDate, RETIREMENT_AGE_FEMALE, RETIREMENT_AGE_MALE } from "./retirement";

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

describe("тэтгэвэр (Q-56)", () => {
  it("Q-56: нас төрсөн өдрөөр бүтэн нас тооцно", () => {
    expect(calcAge("1990-06-15", new Date(2026, 5, 14))).toBe(35);
    expect(calcAge("1990-06-15", new Date(2026, 5, 15))).toBe(36);
  });
  it("Q-56: threshDate yearsAgo жилийн өмнө", () => {
    expect(threshDate(new Date(2026, 10, 5), 2)).toBe("2024-11-05");
  });
  it("Q-56: одоогийн код эм 60, эр 65 тогтмол", () => {
    expect(RETIREMENT_AGE_FEMALE).toBe(60);
    expect(RETIREMENT_AGE_MALE).toBe(65);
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
