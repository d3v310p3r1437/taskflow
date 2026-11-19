/** `?tab=` helpers shared by server pages and client tab bars (PHASE6 6.0 / NV-08). */
export interface TabDef<K extends string = string> {
  key: K;
  label: string;
  /** false → tab hidden (the user lacks the permission); the server must not render its content either */
  visible?: boolean;
}

/** The requested tab if it exists and is visible, otherwise the first visible one (or `fallback`). */
export function resolveTab<K extends string>(requested: string | string[] | undefined, tabs: readonly TabDef<K>[], fallback?: K): K | null {
  const visible = tabs.filter((t) => t.visible !== false);
  const want = Array.isArray(requested) ? requested[0] : requested;
  const hit = visible.find((t) => t.key === want);
  if (hit) return hit.key;
  if (fallback && visible.some((t) => t.key === fallback)) return fallback;
  return visible[0]?.key ?? null;
}

export function tabHref(pathname: string, key: string, params?: URLSearchParams | Record<string, string>): string {
  const q = new URLSearchParams(params instanceof URLSearchParams ? params : params ?? {});
  q.set("tab", key);
  return `${pathname}?${q.toString()}`;
}

/** Same rule as the permissions provider: "*" (super-admin) or any of the keys. */
export function canAny(perms: readonly string[], keys: readonly string[]): boolean {
  return perms.includes("*") || keys.some((k) => perms.includes(k));
}
