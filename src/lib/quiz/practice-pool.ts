// 4.7 шийдвэр 5: дадлагын сан нийтлэгдсэн жинхэнэ/заавал тесттэй давхцахгүй — тухайн мөчид нээлттэй
// standard/compliance тестийн найрлагад орсон ангилал+түвшний мөрийг дадлагын найрлагаас хасна.

export function excludeProtectedCombos<T extends { categoryId: string; difficulty: string }>(
  comps: T[],
  protectedCombos: { categoryId: string; difficulty: string }[],
): T[] {
  const p = new Set(protectedCombos.map((c) => `${c.categoryId}:${c.difficulty}`));
  return comps.filter((c) => !p.has(`${c.categoryId}:${c.difficulty}`));
}
