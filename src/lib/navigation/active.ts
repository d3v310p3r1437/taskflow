/**
 * Picks the nav href that best matches the current path: exact match, else the longest href that is a
 * path-segment prefix of it ("/hr" matches "/hr/123" but not "/hrx"; "/hr/children" beats "/hr").
 */
export function matchesPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href.endsWith("/") ? href : `${href}/`);
}

export function activeNavHref(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    const path = href.split("?")[0];
    if (matchesPath(pathname, path) && (!best || path.length > best.split("?")[0].length)) best = href;
  }
  return best;
}
