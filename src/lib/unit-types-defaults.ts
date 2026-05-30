/**
 * Default unit types seeded for every new organization.
 * Used by createOrganization (server action) and scripts/seed.ts.
 * Not a "use server" file — plain module importable anywhere.
 */

export interface DefaultUnitTypeRow {
  organizationId: string;
  name: string;
  icon: string;
  orderIndex: number;
  isActive: true;
}

export function getDefaultUnitTypeValues(organizationId: string): DefaultUnitTypeRow[] {
  return [
    { organizationId, name: "Газ",    icon: "Building2",  orderIndex: 0, isActive: true },
    { organizationId, name: "Хэлтэс", icon: "LayoutGrid", orderIndex: 1, isActive: true },
    { organizationId, name: "Алба",   icon: "Layers",     orderIndex: 2, isActive: true },
    { organizationId, name: "Баг",    icon: "Users",      orderIndex: 3, isActive: true },
  ];
}

/** Lucide icon names available to choose from in the unit-type form. */
export const AVAILABLE_ICONS = [
  { name: "Building2",  label: "Барилга" },
  { name: "LayoutGrid", label: "Хүснэгт" },
  { name: "Layers",     label: "Давхарга" },
  { name: "Users",      label: "Хэрэглэгчид" },
  { name: "DoorOpen",   label: "Хаалга" },
  { name: "Briefcase",  label: "Цүнх" },
  { name: "FolderOpen", label: "Хавтас" },
  { name: "Globe",      label: "Дэлхий" },
] as const;
