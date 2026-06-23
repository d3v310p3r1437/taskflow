import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { parseRegisterNo, calcAgeYMD, fmtAgeYMD } from "./parse-register";

// ── parseRegisterNo ──────────────────────────────────────────────────────────

describe("parseRegisterNo", () => {
  describe("1900-аад он: monthCode 1–12", () => {
    it("УБ98123145 → 1998-12-31, female (register[8]='4' тэгш)", () => {
      // digits="98123145": year=98, month=12, day=31, register[8]='4'
      const r = parseRegisterNo("УБ98123145");
      expect(r).not.toBeNull();
      expect(r!.birthDate.getFullYear()).toBe(1998);
      expect(r!.birthDate.getMonth()).toBe(11); // 0-indexed: December
      expect(r!.birthDate.getDate()).toBe(31);
      expect(r!.gender).toBe("female");
    });

    it("УБ98123155 → 1998-12-31, male (register[8]='5' сондгой)", () => {
      const r = parseRegisterNo("УБ98123155");
      expect(r).not.toBeNull();
      expect(r!.birthDate.getFullYear()).toBe(1998);
      expect(r!.birthDate.getMonth()).toBe(11);
      expect(r!.birthDate.getDate()).toBe(31);
      expect(r!.gender).toBe("male");
    });

    it("1-р сарын огноо", () => {
      // УБ85011522: year=85, month=01, day=15, register[8]='2' тэгш → female
      const r = parseRegisterNo("УБ85011522");
      expect(r).not.toBeNull();
      expect(r!.birthDate.getFullYear()).toBe(1985);
      expect(r!.birthDate.getMonth()).toBe(0);
      expect(r!.birthDate.getDate()).toBe(15);
      expect(r!.gender).toBe("female");
    });
  });

  describe("2000-аад он: monthCode 21–32", () => {
    it("УБ03211231 → 2003-01-12, male (register[8]='3' сондгой)", () => {
      // digits="03211231": year=03, monthCode=21→month=1, day=12, register[8]='3'
      const r = parseRegisterNo("УБ03211231");
      expect(r).not.toBeNull();
      expect(r!.birthDate.getFullYear()).toBe(2003);
      expect(r!.birthDate.getMonth()).toBe(0); // January
      expect(r!.birthDate.getDate()).toBe(12);
      expect(r!.gender).toBe("male");
    });

    it("monthCode 32 → 12 дугаар сар (2000+)", () => {
      // УБ10321512: year=10, monthCode=32→month=12, day=15, register[8]='1' сондгой → male
      const r = parseRegisterNo("УБ10321512");
      expect(r).not.toBeNull();
      expect(r!.birthDate.getFullYear()).toBe(2010);
      expect(r!.birthDate.getMonth()).toBe(11); // December
      expect(r!.birthDate.getDate()).toBe(15);
      expect(r!.gender).toBe("male");
    });
  });

  describe("хүчингүй форматууд → null", () => {
    it("латин үсэг (Latin letters)", () => {
      expect(parseRegisterNo("AB98123145")).toBeNull();
    });

    it("богино (7 оронтой)", () => {
      expect(parseRegisterNo("УБ9812314")).toBeNull();
    });

    it("хэт урт", () => {
      expect(parseRegisterNo("УБ981231456")).toBeNull();
    });

    it("хоосон string", () => {
      expect(parseRegisterNo("")).toBeNull();
    });
  });

  describe("хүчингүй сарын код → null", () => {
    it("monthCode 13 (13–20 бүс хүчингүй)", () => {
      // УБ98130145: monthCode=13 → null
      expect(parseRegisterNo("УБ98130145")).toBeNull();
    });

    it("monthCode 20 (хүчингүй бүс)", () => {
      expect(parseRegisterNo("УБ98200145")).toBeNull();
    });

    it("monthCode 00 (хүчингүй)", () => {
      expect(parseRegisterNo("УБ98000145")).toBeNull();
    });
  });

  describe("байхгүй огноо → null", () => {
    it("2-р сарын 30 (Февраль 30 байхгүй)", () => {
      // УБ98023012: year=98, month=02, day=30 → null
      expect(parseRegisterNo("УБ98023012")).toBeNull();
    });

    it("11-р сарын 31 (30 хоногтой сар)", () => {
      // УБ00113112: month=11, day=31 → null
      expect(parseRegisterNo("УБ00113112")).toBeNull();
    });
  });
});

// ── calcAgeYMD ───────────────────────────────────────────────────────────────
// "Өнөөдөр" = 2026-06-23 (vi.setSystemTime тогтоосон)

describe("calcAgeYMD", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 23, 12, 0, 0)); // June 23, 2026 12:00 local
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("null/undefined → null", () => {
    expect(calcAgeYMD(null)).toBeNull();
    expect(calcAgeYMD(undefined)).toBeNull();
  });

  it("хоосон string → null", () => {
    expect(calcAgeYMD("")).toBeNull();
  });

  it("буруу формат → null", () => {
    expect(calcAgeYMD("not-a-date")).toBeNull();
  });

  it("өнөөдөр ойн өдөр → {years, months:0, days:0}", () => {
    // 2000-06-23 → өнөөдөр 2026-06-23, яг 26 нас
    const r = calcAgeYMD("2000-06-23");
    expect(r).toEqual({ years: 26, months: 0, days: 0 });
  });

  it("хойшдоо өдрийн нас (сар дотор)", () => {
    // 2000-04-15 → 26 нас 2 сар 8 өдөр (23-15=8)
    const r = calcAgeYMD("2000-04-15");
    expect(r).toEqual({ years: 26, months: 2, days: 8 });
  });

  it("өдөр сөрөг болоход сар хасна", () => {
    // 2000-06-25 → 23 < 25: days=-2 → months--, days+=31(May) → {years:25, months:11, days:29}
    const r = calcAgeYMD("2000-06-25");
    expect(r).toEqual({ years: 25, months: 11, days: 29 });
  });

  it("сар сөрөг болоход жил хасна", () => {
    // 2000-08-10 → months=5-7=-2 → years--, months+=12 → {years:25, months:10, days:13}
    const r = calcAgeYMD("2000-08-10");
    expect(r).toEqual({ years: 25, months: 10, days: 13 });
  });
});

// ── fmtAgeYMD ────────────────────────────────────────────────────────────────

describe("fmtAgeYMD", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 23, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("null → '—'", () => expect(fmtAgeYMD(null)).toBe("—"));
  it("undefined → '—'", () => expect(fmtAgeYMD(undefined)).toBe("—"));
  it("буруу формат → '—'", () => expect(fmtAgeYMD("bad")).toBe("—"));

  it("яг 26 нас → '26 нас'", () => {
    expect(fmtAgeYMD("2000-06-23")).toBe("26 нас");
  });

  it("26 нас 2 сар 8 өдөр", () => {
    expect(fmtAgeYMD("2000-04-15")).toBe("26 нас 2 сар 8 өдөр");
  });

  it("жилгүй зөвхөн сар, өдөр", () => {
    // 2026-04-15: years=0, months=2, days=8
    expect(fmtAgeYMD("2026-04-15")).toBe("2 сар 8 өдөр");
  });

  it("өнөөдөр төрсөн → 'Өнөөдөр'", () => {
    expect(fmtAgeYMD("2026-06-23")).toBe("Өнөөдөр");
  });
});
