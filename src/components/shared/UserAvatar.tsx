/**
 * Shared аватар — зураг эсвэл нэрийн эхний үсэг + сонголтоор цолны tier ХҮРЭЭ.
 *
 * RSC болон client-д хоёуланд ажиллана ("use client" биш, hook ашиглахгүй).
 * Чат/feed/профайл/жагсаалт бүгд ЭНЭ нэг компонентыг ашиглана.
 *
 * ⚠️ Гүйцэтгэл: tier өнгийг PROPS-оор дамжуулна (нэмэлт query биш).
 * ⚠️ Өнгө: ringColor нь CSS var токен байх ёстой (--badge-*); inline hex БИШ.
 */
import { getUserColor } from "@/lib/utils/unit-colors";
import { resolveBadgeIcon } from "@/lib/badges/icons";

export type UserAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZES: Record<UserAvatarSize, { box: string; text: string; icon: string; ring: number }> = {
  xs: { box: "h-7 w-7",   text: "text-[10px]", icon: "text-[9px]",  ring: 2 },
  sm: { box: "h-8 w-8",   text: "text-xs",     icon: "text-[10px]", ring: 2 },
  md: { box: "h-10 w-10", text: "text-sm",     icon: "text-xs",     ring: 2 },
  lg: { box: "h-12 w-12", text: "text-base",   icon: "text-sm",     ring: 2 },
  xl: { box: "h-16 w-16", text: "text-lg",     icon: "text-base",   ring: 3 },
};

interface UserAvatarProps {
  src?:       string | null;
  name:       string;            // initials + alt-д
  size?:      UserAvatarSize;
  ringColor?: string | null;     // CSS var токен өгвөл tier хүрээ зурна
  tierIcon?:  string | null;     // булан дахь жижиг тэмдэг (сонголтоор)
  colorSeed?: string;            // тогтвортой fallback өнгөнд (id гэх мэт)
  className?: string;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

export function UserAvatar({
  src, name, size = "md", ringColor, tierIcon, colorSeed, className,
}: UserAvatarProps) {
  const s = SIZES[size];
  const color = getUserColor(colorSeed ?? name);
  const ringStyle = ringColor
    ? { outline: `${s.ring}px solid ${ringColor}`, outlineOffset: "2px" }
    : undefined;

  return (
    <span className={`relative inline-flex flex-shrink-0 ${className ?? ""}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          className={`${s.box} rounded-full object-cover border border-border`}
          style={ringStyle}
        />
      ) : (
        <span
          className={`${s.box} ${s.text} rounded-full flex items-center justify-center font-semibold border border-border`}
          style={{ backgroundColor: color.bg, color: color.text, ...ringStyle }}
          aria-label={name}
        >
          {initialsOf(name)}
        </span>
      )}
      {ringColor && tierIcon && (() => {
        const LucideIco = resolveBadgeIcon(tierIcon);
        return (
          <span
            className={`${s.icon} absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full bg-card px-0.5 leading-none border border-border`}
            style={{ color: ringColor }}
            aria-hidden
          >
            {LucideIco ? <LucideIco size={SIZES[size].ring === 3 ? 12 : 10} /> : tierIcon}
          </span>
        );
      })()}
    </span>
  );
}
