// RM-05: retirement basis under «Нийгмийн даатгалын сангаас олгох тэтгэврийн тухай»
// хууль (2023-07-07, in force 2024-01-01), 5.1. Pure module — imported by the DB schema
// and by client components, so no server imports here.
//
// "general" = 5.1.1 (age by birth year, see retirement.ts). The concessional ages below
// are fixed by the law (the birth-year increase applies to 5.1.1 only). Eligibility
// (contribution years, years in the condition) is not tracked here — HR picks the basis
// from social-insurance documents. 5.1.7 has no age: HR enters the date.

export const PENSION_BASIS = ["general", "5.1.2", "5.1.3", "5.1.4", "5.1.5", "5.1.6", "5.1.7"] as const;
export type PensionBasis = (typeof PENSION_BASIS)[number];

/** Concessional age in years by gender; null = not available for that gender / no fixed age. */
export const CONCESSION_AGE: Record<Exclude<PensionBasis, "general" | "5.1.7">, { male: number | null; female: number }> = {
  "5.1.2": { male: 60,   female: 55 },
  "5.1.3": { male: null, female: 50 },
  "5.1.4": { male: 50,   female: 45 },
  "5.1.5": { male: 55,   female: 50 },
  "5.1.6": { male: 55,   female: 50 },
};

export const PENSION_BASIS_LABELS: Record<PensionBasis, string> = {
  general: "Ерөнхий (5.1.1)",
  "5.1.2": "5.1.2 — 25 жил шимтгэлтэй",
  "5.1.3": "5.1.3 — 4+ хүүхэд өсгөсөн эх",
  "5.1.4": "5.1.4 — газрын доор, хортой, халуун",
  "5.1.5": "5.1.5 — хүнд нөхцөл",
  "5.1.6": "5.1.6 — малчин",
  "5.1.7": "5.1.7 — урлаг, төмөр замын хамгаалалт",
};

/** One-line condition summary shown under the select. */
export const PENSION_BASIS_HINTS: Record<PensionBasis, string> = {
  general: "Төрсөн оноор: эр 60→65, эм 55→65 (жил бүр +3 сар); 20 жил шимтгэл.",
  "5.1.2": "Эр 60, эм 55. Шимтгэл 25 жил (шилжилтийн журмаар 2023 онд 21 жил 6 сар, жил бүр +3 сар).",
  "5.1.3": "Эм 50. Төрүүлсэн/3 хүртэл настайд үрчилсэн 4+ хүүхдээ 6 нас хүртэл өсгөсөн; 20 жил шимтгэл.",
  "5.1.4": "Эр 50, эм 45. Нийт 20 жил, үүнээс эр 10 / эм 7 жил 6 сар тухайн нөхцөлд.",
  "5.1.5": "Эр 55, эм 50. Нийт 20 жил, үүнээс эр 12 жил 6 сар / эм 10 жил хүнд нөхцөлд.",
  "5.1.6": "Эр 55, эм 50. Нийт 20 жил, үүнээс эр 15 / эм 12 жил 6 сар малчнаар.",
  "5.1.7": "Нас заагаагүй — тэтгэвэр тогтоолгох эрх үүсэх огноог оруулна.",
};

export function normalizePensionBasis(v: unknown): PensionBasis {
  return (PENSION_BASIS as readonly string[]).includes(v as string) ? (v as PensionBasis) : "general";
}
