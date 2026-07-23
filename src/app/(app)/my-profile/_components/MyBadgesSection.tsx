"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Star, Pin, PinOff, Eye, EyeOff, Gem } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared";
import {
  setFeaturedBadge, toggleBadgesVisible, setBadgeHidden,
  type MyBadgeItem, type MyBadgesData,
} from "@/server/actions/my-badges";

function unitLabel(unit: MyBadgeItem["unit"], n: number): string {
  if (unit === "year") return `${n} жил`;
  return `${n}`;
}

// ── 5 одны дэвшил ──────────────────────────────────────────────
function ProgressStars({ badge }: { badge: MyBadgeItem }) {
  if (badge.isMaxTier) {
    return (
      <span className="inline-flex items-center gap-0.5" title="Дээд түвшин" style={{ color: badge.tierColor }}>
        <Gem className="h-4 w-4 fill-current" />
        <span className="text-xs font-medium">Дээд түвшин</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className="h-3.5 w-3.5"
          style={{ color: badge.tierColor }}
          fill={i < badge.stars ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

// ── Нэг цолны карт ─────────────────────────────────────────────
function BadgeCard({
  badge, isFeatured, onFeature, onHide, busy,
}: {
  badge:      MyBadgeItem;
  isFeatured: boolean;
  onFeature:  () => void;
  onHide:     (hidden: boolean) => void;
  busy:       boolean;
}) {
  return (
    <div
      className="relative rounded-xl border bg-card p-4 shadow-sm"
      style={{ borderColor: badge.isHidden ? "var(--border)" : badge.tierColor }}
    >
      <div className="flex items-start gap-3">
        <div
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-xl"
          style={{ backgroundColor: "var(--muted)", outline: `2px solid ${badge.tierColor}`, outlineOffset: "1px" }}
        >
          {badge.icon ?? "🏅"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{badge.name}</p>
          <p className="text-xs font-medium" style={{ color: badge.tierColor }}>{badge.tierName}</p>
        </div>
        {/* Featured pin */}
        <button
          type="button"
          onClick={onFeature}
          disabled={busy || badge.isHidden}
          title={isFeatured ? "Онцлохоос хасах" : "Аватар хүрээнд онцлох"}
          className="flex-shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          {isFeatured ? <Pin className="h-4 w-4 fill-current text-foreground" /> : <PinOff className="h-4 w-4" />}
        </button>
      </div>

      {/* Progress */}
      <div className="mt-3 space-y-1.5">
        <ProgressStars badge={badge} />
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${badge.progressPct}%`, backgroundColor: badge.tierColor }}
          />
        </div>
        {!badge.isMaxTier && badge.remaining != null && (
          <p className="text-[11px] text-muted-foreground">
            Дараагийн шат хүртэл {unitLabel(badge.unit, badge.remaining)}
          </p>
        )}
      </div>

      {/* Hide toggle */}
      <button
        type="button"
        onClick={() => onHide(!badge.isHidden)}
        disabled={busy}
        className="mt-3 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-40"
      >
        {badge.isHidden ? <><EyeOff className="h-3 w-3" /> Нуугдсан — харуулах</> : <><Eye className="h-3 w-3" /> Нуух</>}
      </button>
    </div>
  );
}

// ── Үндсэн хэсэг ───────────────────────────────────────────────
export function MyBadgesSection({ initial }: { initial: MyBadgesData }) {
  const [badges, setBadges]     = useState(initial.badges);
  const [visible, setVisible]   = useState(initial.badgesVisible);
  const [featured, setFeatured] = useState(initial.featuredBadgeId);
  const [isPending, startTransition] = useTransition();

  function handleVisible(val: boolean) {
    setVisible(val);
    startTransition(async () => {
      const r = await toggleBadgesVisible(val);
      if (!r.ok) { setVisible(!val); toast.error(r.error); }
    });
  }

  function handleFeature(badge: MyBadgeItem) {
    const next = featured === badge.badgeId ? null : badge.badgeId;
    setFeatured(next);
    startTransition(async () => {
      const r = await setFeaturedBadge(next);
      if (!r.ok) { setFeatured(featured); toast.error(r.error); }
      else toast.success(next ? "Онцолсон цол шинэчлэгдлээ." : "Онцлохыг цуцаллаа.");
    });
  }

  function handleHide(badge: MyBadgeItem, hidden: boolean) {
    setBadges((prev) => prev.map((b) => (b.badgeId === badge.badgeId ? { ...b, isHidden: hidden } : b)));
    if (hidden && featured === badge.badgeId) setFeatured(null);
    startTransition(async () => {
      const r = await setBadgeHidden(badge.badgeId, hidden);
      if (!r.ok) {
        setBadges((prev) => prev.map((b) => (b.badgeId === badge.badgeId ? { ...b, isHidden: !hidden } : b)));
        toast.error(r.error);
      }
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Миний цол</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Таны амжилтын хүлээн зөвшөөрөл. Хэнтэй ч харьцуулагдахгүй — зөвхөн таны дэвшил.
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <Label htmlFor="badges-visible" className="cursor-pointer text-xs text-muted-foreground">
            Цол харуулах
          </Label>
          <Switch id="badges-visible" checked={visible} onCheckedChange={handleVisible} disabled={isPending} />
        </div>
      </div>

      {badges.length === 0 ? (
        <EmptyState
          icon={Star}
          title="Одоогоор цол алга"
          description="Ажиллах хугацаа, тест, оролцоо зэргээр цол автоматаар нэмэгдэнэ."
        />
      ) : !visible ? (
        <p className="rounded-lg bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
          Таны цол бусдад нуугдсан байна. Дээрх товчоор дахин харуулж болно.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {badges.map((b) => (
            <BadgeCard
              key={b.badgeId}
              badge={b}
              isFeatured={featured === b.badgeId}
              onFeature={() => handleFeature(b)}
              onHide={(hidden) => handleHide(b, hidden)}
              busy={isPending}
            />
          ))}
        </div>
      )}
    </div>
  );
}
