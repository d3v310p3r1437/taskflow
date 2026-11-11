// Subtypes that can coexist with a primary appointment (don't displace it)
export const SECONDARY_SUBTYPES = ["havsran", "tur_orlon", "hunii_oron_tur"] as const;
export const PRIMARY_SUBTYPES = ["undsen", "geree", "turshilt"] as const;

export function isPrimarySubtype(subtype: string | null | undefined): boolean {
  return !subtype || !(SECONDARY_SUBTYPES as readonly string[]).includes(subtype);
}
