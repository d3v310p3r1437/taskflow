"use client";

import { usePathname } from "next/navigation";
import { buildBreadcrumbs } from "@/lib/navigation/breadcrumbs";
import { BreadcrumbTrail } from "./BreadcrumbTrail";

/** URL-derived breadcrumbs for pages that do not pass their own (NV-05). Hidden on top-level pages. */
export function AutoBreadcrumbs() {
  const crumbs = buildBreadcrumbs(usePathname());
  return crumbs.length >= 2 ? <BreadcrumbTrail crumbs={crumbs} /> : null;
}
