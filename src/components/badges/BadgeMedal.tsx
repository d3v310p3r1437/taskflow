/**
 * Цолны МЕДАЛЬ — давхаргат CSS/lucide дүрслэл (зураг файлгүй, масштаблагдана).
 *
 * Зарчим: ЦӨМ icon нь цолыг таниулна (өөрчлөгдөхгүй), TIER нь ХҮРЭЭ/ЧИМЭГЛЭЛ/
 * эффектээр ялгарна. Бүх өнгө --badge-* токеноос (color-mix/OKLCH) — inline hex ХОРИОТОЙ.
 * RSC + client-д ажиллана ("use client" биш).
 */
import { resolveBadgeIcon } from "@/lib/badges/icons";

export type BadgeMedalSize = "sm" | "md" | "lg" | "xl";

const DIMS: Record<BadgeMedalSize, { box: number; icon: number; deco: number; lvl: number }> = {
  sm: { box: 30, icon: 15, deco: 11, lvl: 12 },
  md: { box: 46, icon: 23, deco: 15, lvl: 14 },
  lg: { box: 66, icon: 32, deco: 20, lvl: 16 },
  xl: { box: 92, icon: 44, deco: 26, lvl: 20 },
};

interface BadgeMedalProps {
  coreIcon?:  string | null;  // lucide нэр эсвэл эможи
  tierIcon?:  string | null;  // tier чимэглэл (lucide нэр эсвэл эможи); хоосон бол чимэглэлгүй
  tierLevel:  number;         // 1–4
  color:      string;         // өнгө токен: var(--badge-*)
  size?:      BadgeMedalSize;
  showLevel?: boolean;        // tier түвшний тоо булан дээр
  className?: string;
}

/** tier-ийн хүрээ (inset shadow) + t4 гэрэлтэлт. Бүгд токен өнгөнөөс. */
function frameShadow(color: string, level: number): string {
  const dark  = `color-mix(in oklch, ${color} 62%, black)`;
  const light = `color-mix(in oklch, ${color} 45%, white)`;
  switch (level) {
    case 1:  return `inset 0 0 0 2px ${dark}`;
    case 2:  return `inset 0 0 0 2px ${light}, inset 0 0 0 4px ${dark}`;
    case 3:  return `inset 0 0 0 2px ${light}, inset 0 0 0 5px ${dark}`;
    case 4:  return `inset 0 0 0 2px ${light}, inset 0 0 0 5px ${dark}, 0 0 14px 2px color-mix(in oklch, ${color} 55%, transparent)`;
    default: return `inset 0 0 0 2px ${dark}`;
  }
}

/** Icon нэрийг lucide-аар, эс бөгөөс эможи/текстээр буулгана. Дахин ашиглагдана. */
export function BadgeGlyph({
  name, sizePx, color, className,
}: { name?: string | null; sizePx: number; color?: string; className?: string }) {
  const Lucide = resolveBadgeIcon(name);
  if (Lucide) return <Lucide size={sizePx} color={color} strokeWidth={2.2} absoluteStrokeWidth className={className} />;
  // Эможи/текст fallback (хуучин өгөгдөл)
  return <span className={className} style={{ fontSize: sizePx * 0.9, lineHeight: 1 }}>{name ?? "🏅"}</span>;
}

export function BadgeMedal({
  coreIcon, tierIcon, tierLevel, color, size = "md", showLevel = false, className,
}: BadgeMedalProps) {
  const d = DIMS[size];
  const iconColor = `color-mix(in oklch, ${color} 45%, black)`;

  return (
    <span
      className={`relative inline-flex flex-shrink-0 items-center justify-center rounded-full ${className ?? ""}`}
      style={{
        width: d.box,
        height: d.box,
        // Гялалзсан медаль — гол дунд гэрэлтэй, ирмэг рүү тод
        background: `radial-gradient(circle at 35% 28%, color-mix(in oklch, ${color} 45%, white 55%), ${color} 62%, color-mix(in oklch, ${color} 70%, black 30%))`,
        boxShadow: frameShadow(color, tierLevel),
      }}
      aria-hidden
    >
      <BadgeGlyph name={coreIcon} sizePx={d.icon} color={iconColor} />

      {/* tier чимэглэл — доод баруун булан */}
      {tierIcon && (
        <span
          className="absolute -bottom-0.5 -right-0.5 inline-flex items-center justify-center rounded-full border"
          style={{
            width: d.deco + 6,
            height: d.deco + 6,
            background: `color-mix(in oklch, ${color} 30%, white 70%)`,
            borderColor: `color-mix(in oklch, ${color} 60%, black)`,
          }}
        >
          <BadgeGlyph name={tierIcon} sizePx={d.deco} color={`color-mix(in oklch, ${color} 55%, black)`} />
        </span>
      )}

      {/* tier түвшний тоо — дээд баруун */}
      {showLevel && (
        <span
          className="absolute -top-1 -right-1 inline-flex items-center justify-center rounded-full font-bold text-white"
          style={{
            width: d.lvl,
            height: d.lvl,
            fontSize: d.lvl * 0.62,
            background: `color-mix(in oklch, ${color} 70%, black 30%)`,
          }}
        >
          {tierLevel}
        </span>
      )}
    </span>
  );
}
