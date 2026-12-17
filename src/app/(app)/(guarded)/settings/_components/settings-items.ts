import { Heart, Target, ShieldCheck, Sparkles, Award, Scale, Blocks } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** PC-05: one list for the /settings overview cards and the settings sub-menu. */
export interface SettingsItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  anyPermission: string[];
}

export const SETTINGS_ITEMS: SettingsItem[] = [
  {
    href: "/settings/values",
    label: "Үнэт зүйлс",
    description: "Байгууллагын үнэт зүйлсийн жагсаалт болон тэдгээрийн дараалал, идэвхтэй байдлыг удирдах.",
    icon: Heart,
    anyPermission: ["values:manage"],
  },
  {
    href: "/settings/vision",
    label: "Алсын хараа",
    description: "Байгууллагын алсын харааны болон эрхэм зорилгын мэдэгдлийг тохируулах.",
    icon: Target,
    anyPermission: ["vision:manage"],
  },
  {
    href: "/settings/competencies",
    label: "Ур чадвар",
    description: "360° санал өгөхөд ашиглах ур чадваруудын жагсаалт, дараалал, идэвхтэй байдлыг удирдах.",
    icon: Sparkles,
    anyPermission: ["review:manage"],
  },
  {
    href: "/settings/badges",
    label: "Цол",
    description: "Ажилтны амжилтын цол, түвшний нэр, өнгө, босгыг тохируулах болон гараар олгох.",
    icon: Award,
    anyPermission: ["badge:manage"],
  },
  {
    href: "/settings/evaluation",
    label: "Үнэлгээний тохиргоо",
    description: "Гүйцэтгэлийн үнэлгээний нэгдсэн онооны жин (төлөвлөгөө / хурлын үүрэг) болон A–F босго.",
    icon: Scale,
    anyPermission: ["evaluation-config:read", "evaluation-config:update"],
  },
  {
    href: "/settings/safety",
    label: "ХАБЭА заавар",
    description: "Нэгж бүрийн хөдөлмөрийн аюулгүй байдал, эрүүл ахуйн зааврыг тохируулах.",
    icon: ShieldCheck,
    anyPermission: ["safety:manage", "safety:manage:unit"],
  },
  {
    href: "/settings/modules",
    label: "Модулиуд",
    description: "Байгууллагад идэвхтэй модулиудын жагсаалт (зөвхөн харах). Асаах/унтраахыг системийн супер админ хийнэ.",
    icon: Blocks,
    anyPermission: ["organizations:update"],
  },
];

export function visibleSettingsItems(perms: readonly string[]): SettingsItem[] {
  return SETTINGS_ITEMS.filter((i) => perms.includes("*") || i.anyPermission.some((p) => perms.includes(p)));
}
