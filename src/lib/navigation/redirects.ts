/**
 * Permanent redirects for pages merged in PHASE6 (old URLs live on in notification links stored in the DB,
 * bookmarks and muscle memory — never remove an entry). Consumed by next.config.ts `redirects()`.
 * tests/unit/nav-redirects.test.ts checks every destination is a real page and no source still has one.
 */
export interface NavRedirect {
  source: string;
  destination: string;
}

export const NAV_REDIRECTS: NavRedirect[] = [];
