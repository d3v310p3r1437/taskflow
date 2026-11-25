"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus, Pencil, Check, X, ChevronUp, ChevronDown, Eye, EyeOff,
  Loader2, RefreshCw, Gift, Trash2, Palette, AlertTriangle, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updateBadgeDefinition,
  updateBadgeTier,
  reorderBadges,
  createBadgeDefinition,
  recomputeBadges,
  awardManualBadge,
  revokeBadge,
} from "@/server/actions/badges";
import type { BadgeDefItem, BadgeTierItem, BadgeUserOption } from "@/server/actions/badges";
import { cn } from "@/lib/utils";
import { BadgeMedal } from "@/components/badges/BadgeMedal";
import { BADGE_CORE_ICON_NAMES, BADGE_TIER_ICON_NAMES } from "@/lib/badges/icons";
import { hexToOklch, contrastWarning, OKLCH_RE } from "@/lib/badges/color";
import { IconPicker } from "./IconPicker";

// Preset tier өнгө (сервер BADGE_TIER_COLORS-оор дахин шалгана)
const TIER_COLORS = [
  { value: "var(--badge-bronze)",  label: "Хүрэл" },
  { value: "var(--badge-silver)",  label: "Мөнгө" },
  { value: "var(--badge-gold)",    label: "Алт" },
  { value: "var(--badge-diamond)", label: "Очир" },
] as const;

// ── Tier өнгө сонгогч — preset swatch + "өөр өнгө" (hex→OKLCH) + контраст ──
function TierColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const isCustom = OKLCH_RE.test(value);
  const [hex, setHex] = useState("#d4a017");
  const warn = isCustom ? contrastWarning(hex) : null;

  function pickHex(h: string) {
    setHex(h);
    const oklch = hexToOklch(h);
    if (oklch) onChange(oklch);
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        {TIER_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => onChange(c.value)}
            title={c.label}
            className={cn("h-8 w-8 rounded-full border-2", value === c.value ? "border-foreground" : "border-transparent")}
            style={{ backgroundColor: c.value }}
          />
        ))}
        {/* Өөр өнгө — native color picker */}
        <label
          title="Өөр өнгө"
          className={cn(
            "relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2",
            isCustom ? "border-foreground" : "border-dashed border-muted-foreground/50",
          )}
          style={isCustom ? { backgroundColor: value } : undefined}
        >
          <Palette className={cn("h-3.5 w-3.5", isCustom ? "text-background" : "text-muted-foreground")} />
          <input
            type="color"
            value={hex}
            onChange={(e) => pickHex(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
      {warn && (
        <p className="flex items-center gap-1 text-[11px] text-warning">
          <AlertTriangle className="h-3 w-3" />
          {warn === "dark"
            ? "Хэт бараан — dark горимд бүдгэрч магадгүй."
            : "Хэт цайвар — light горимд бүдгэрч магадгүй."}
        </p>
      )}
    </div>
  );
}

interface Props {
  initialBadges: BadgeDefItem[];
  users:         BadgeUserOption[];
}

const inputCls =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm";

export function BadgesClient({ initialBadges, users }: Props) {
  const [badges, setBadges] = useState<BadgeDefItem[]>(initialBadges);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  // Panels
  const [showCreate, setShowCreate] = useState(false);
  const [showAward, setShowAward]   = useState(false);
  const [showRevoke, setShowRevoke] = useState(false);

  // Inline edit targets
  const [editDefId,  setEditDefId]  = useState<string | null>(null);
  const [editTierId, setEditTierId] = useState<string | null>(null);

  // ── Recompute ────────────────────────────────────────────────
  function handleRecompute() {
    startTransition(async () => {
      const r = await recomputeBadges();
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${r.data.count} ажилтны цол дахин тооцоолов.`);
    });
  }

  // ── Reorder ──────────────────────────────────────────────────
  function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= badges.length) return;
    const next = [...badges];
    [next[idx], next[j]] = [next[j], next[idx]];
    setBadges(next);
    startTransition(async () => {
      const r = await reorderBadges(next.map((b) => b.id));
      if (!r.ok) toast.error(r.error);
    });
  }

  // ── Def update helper (toggle active + inline edit) ──────────
  function saveDef(badge: BadgeDefItem, patch: Partial<Pick<BadgeDefItem, "name" | "description" | "icon" | "isActive">>) {
    // BADGE-005: a field present in the patch wins even when cleared (undefined) — `??` used to
    // bring the old description/icon back. Absent fields (e.g. the active toggle) keep their value.
    const pick = <K extends "description" | "icon">(k: K) => ((k in patch ? patch[k] : badge[k]) || undefined);
    const payload = {
      name:        patch.name ?? badge.name,
      description: pick("description"),
      icon:        pick("icon"),
      isActive:    patch.isActive ?? badge.isActive,
    };
    startTransition(async () => {
      const r = await updateBadgeDefinition(badge.id, payload);
      if (!r.ok) { toast.error(r.error); return; }
      setBadges((prev) => prev.map((b) => (b.id === badge.id ? { ...b, ...payload, description: payload.description ?? null, icon: payload.icon ?? null } : b)));
      setEditDefId(null);
      toast.success("Хадгалагдлаа.");
    });
  }

  function saveTier(tier: BadgeTierItem, defId: string, patch: { name: string; color: string; icon?: string; thresholdValue: number }) {
    startTransition(async () => {
      const r = await updateBadgeTier(tier.id, patch);
      if (!r.ok) { toast.error(r.error); return; }
      setBadges((prev) =>
        prev.map((b) =>
          b.id === defId
            ? { ...b, tiers: b.tiers.map((t) => (t.id === tier.id ? { ...t, ...patch, icon: patch.icon ?? null } : t)) }
            : b,
        ),
      );
      setEditTierId(null);
      toast.success("Түвшин хадгалагдлаа.");
    });
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={handleRecompute} disabled={isPending} className="gap-1.5">
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Дахин тооцох
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setShowAward((v) => !v); setShowCreate(false); setShowRevoke(false); }} className="gap-1.5">
          <Gift className="h-3.5 w-3.5" /> Гараар олгох
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setShowRevoke((v) => !v); setShowAward(false); setShowCreate(false); }} className="gap-1.5">
          <Undo2 className="h-3.5 w-3.5" /> Цол буцаах
        </Button>
        <Button size="sm" onClick={() => { setShowCreate((v) => !v); setShowAward(false); }} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" /> Шинэ цол
        </Button>
      </div>

      {showAward && (
        <AwardPanel
          users={users}
          badges={badges.filter((b) => b.metricSource === "manual")}
          isPending={isPending}
          onClose={() => setShowAward(false)}
          onAward={(userId, badgeId, tierLevel, done) =>
            startTransition(async () => {
              const r = await awardManualBadge(userId, badgeId, tierLevel);
              if (!r.ok) { toast.error(r.error); return; }
              toast.success("Цол олголоо.");
              done();
            })
          }
        />
      )}

      {showRevoke && (
        <RevokePanel
          users={users}
          badges={badges}
          isPending={isPending}
          onClose={() => setShowRevoke(false)}
          onRevoke={(userId, badgeId, reason, done) =>
            startTransition(async () => {
              const r = await revokeBadge({ userId, badgeId, reason });
              if (!r.ok) { toast.error(r.error); return; }
              toast.success("Цол буцаагдлаа.");
              done();
              router.refresh();
            })
          }
        />
      )}

      {showCreate && (
        <CreatePanel
          isPending={isPending}
          onClose={() => setShowCreate(false)}
          onCreate={(data, done) =>
            startTransition(async () => {
              const r = await createBadgeDefinition(data);
              if (!r.ok) { toast.error(r.error); return; }
              toast.success("Цол үүслээ.");
              done();
              router.refresh();
            })
          }
        />
      )}

      {/* Badge list */}
      <div className="space-y-3">
        {badges.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Одоогоор цол тохируулаагүй байна.
          </div>
        ) : (
          badges.map((b, idx) => (
            <div key={b.id} className={cn("rounded-xl border border-border bg-card p-4", !b.isActive && "opacity-60")}>
              {/* Header row */}
              <div className="flex items-center gap-3">
                {(() => {
                  const top = b.tiers[b.tiers.length - 1];
                  return (
                    <BadgeMedal
                      coreIcon={b.icon}
                      tierIcon={top?.icon}
                      tierLevel={top?.tierLevel ?? 1}
                      color={top?.color ?? "var(--badge-bronze)"}
                      size="md"
                    />
                  );
                })()}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold">{b.name}</p>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">{b.key}</span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {b.metricSource === "auto" ? (b.metricLabel ?? "Автомат") : "Гараар олгох"}
                    {b.description ? ` · ${b.description}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(idx, -1)} disabled={idx === 0 || isPending} title="Дээш">
                    <ChevronUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(idx, 1)} disabled={idx === badges.length - 1 || isPending} title="Доош">
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditDefId(editDefId === b.id ? null : b.id)} title="Засах">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost" size="icon"
                    className={cn("h-7 w-7", b.isActive ? "text-muted-foreground" : "text-success")}
                    onClick={() => saveDef(b, { isActive: !b.isActive })}
                    disabled={isPending}
                    title={b.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
                  >
                    {b.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>

              {/* Def edit form */}
              {editDefId === b.id && (
                <DefEditForm badge={b} isPending={isPending} onCancel={() => setEditDefId(null)} onSave={(patch) => saveDef(b, patch)} />
              )}

              {/* Tiers */}
              <div className="mt-3 flex flex-wrap gap-2">
                {b.tiers.map((t) =>
                  editTierId === t.id ? (
                    <TierEditForm
                      key={t.id}
                      tier={t}
                      coreIcon={b.icon}
                      isPending={isPending}
                      onCancel={() => setEditTierId(null)}
                      onSave={(patch) => saveTier(t, b.id, patch)}
                    />
                  ) : (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setEditTierId(t.id); setEditDefId(null); }}
                      className="group inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs hover:border-primary/40"
                      title="Түвшин засах"
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                      <span className="font-medium">{t.name}</span>
                      {b.metricSource === "auto" && (
                        <span className="text-muted-foreground">≥ {t.thresholdValue}</span>
                      )}
                      <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                    </button>
                  ),
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Def edit form ──────────────────────────────────────────────
function DefEditForm({
  badge, isPending, onCancel, onSave,
}: {
  badge: BadgeDefItem;
  isPending: boolean;
  onCancel: () => void;
  onSave: (patch: { name: string; description?: string; icon?: string }) => void;
}) {
  const [name, setName] = useState(badge.name);
  const [description, setDescription] = useState(badge.description ?? "");
  const [icon, setIcon] = useState(badge.icon ?? "");
  const top = badge.tiers[badge.tiers.length - 1];

  return (
    <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label className="text-xs">Нэр *</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </div>
      <div className="flex items-center gap-3">
        <div className="flex flex-col items-center gap-1">
          <Label className="text-xs">Урьдчилан харах</Label>
          <BadgeMedal
            coreIcon={icon}
            tierIcon={top?.icon}
            tierLevel={top?.tierLevel ?? 1}
            color={top?.color ?? "var(--badge-gold)"}
            size="lg"
          />
        </div>
        <div className="flex-1 space-y-1">
          <Label className="text-xs">Цөм icon</Label>
          <IconPicker value={icon} onChange={setIcon} names={BADGE_CORE_ICON_NAMES} allowEmoji />
        </div>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label className="text-xs">Тайлбар</Label>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={isPending}>
          <X className="mr-1 h-3.5 w-3.5" /> Болих
        </Button>
        <Button
          size="sm"
          disabled={isPending || !name.trim()}
          onClick={() => onSave({ name: name.trim(), description: description.trim() || undefined, icon: icon.trim() || undefined })}
        >
          <Check className="mr-1 h-3.5 w-3.5" /> Хадгалах
        </Button>
      </div>
    </div>
  );
}

// ── Tier edit form ─────────────────────────────────────────────
function TierEditForm({
  tier, coreIcon, isPending, onCancel, onSave,
}: {
  tier: BadgeTierItem;
  coreIcon: string | null;
  isPending: boolean;
  onCancel: () => void;
  onSave: (patch: { name: string; color: string; icon?: string; thresholdValue: number }) => void;
}) {
  const [name, setName] = useState(tier.name);
  const [color, setColor] = useState(tier.color);
  const [icon, setIcon] = useState(tier.icon ?? "");
  const [threshold, setThreshold] = useState(String(tier.thresholdValue));

  return (
    <div className="w-full space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-start gap-3">
        <div className="flex flex-col items-center gap-1">
          <Label className="text-xs">Харах</Label>
          <BadgeMedal coreIcon={coreIcon} tierIcon={icon} tierLevel={tier.tierLevel} color={color} size="lg" showLevel />
        </div>
        <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Түвшний нэр</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Босго</Label>
            <Input type="number" min={0} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Өнгө</Label>
            <TierColorPicker value={color} onChange={setColor} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Tier чимэглэл</Label>
            <IconPicker value={icon} onChange={setIcon} names={BADGE_TIER_ICON_NAMES} allowEmpty />
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={isPending}>
          <X className="mr-1 h-3.5 w-3.5" /> Болих
        </Button>
        <Button
          size="sm"
          disabled={isPending || !name.trim()}
          onClick={() => onSave({ name: name.trim(), color, icon: icon.trim() || undefined, thresholdValue: Number(threshold) || 0 })}
        >
          <Check className="mr-1 h-3.5 w-3.5" /> Хадгалах
        </Button>
      </div>
    </div>
  );
}

// ── Award panel ────────────────────────────────────────────────
function AwardPanel({
  users, badges, isPending, onClose, onAward,
}: {
  users: BadgeUserOption[];
  badges: BadgeDefItem[];
  isPending: boolean;
  onClose: () => void;
  onAward: (userId: string, badgeId: string, tierLevel: number, done: () => void) => void;
}) {
  const [userId, setUserId] = useState("");
  const [badgeId, setBadgeId] = useState("");
  const [tierLevel, setTierLevel] = useState(1);

  const selectedBadge = badges.find((b) => b.id === badgeId);

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-semibold">Гараар цол олгох</p>
      {badges.length === 0 ? (
        <p className="text-sm text-muted-foreground">Гараар олгох цол алга (зөвхөн гар цол).</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Ажилтан</Label>
              <select className={inputCls} value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">— сонгох —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Цол</Label>
              <select className={inputCls} value={badgeId} onChange={(e) => { setBadgeId(e.target.value); setTierLevel(1); }}>
                <option value="">— сонгох —</option>
                {badges.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Түвшин</Label>
              <select className={inputCls} value={tierLevel} onChange={(e) => setTierLevel(Number(e.target.value))} disabled={!selectedBadge}>
                {selectedBadge?.tiers.map((t) => <option key={t.id} value={t.tierLevel}>{t.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={onClose} disabled={isPending}>Хаах</Button>
            <Button
              size="sm"
              disabled={isPending || !userId || !badgeId}
              onClick={() => onAward(userId, badgeId, tierLevel, () => { setUserId(""); setBadgeId(""); setTierLevel(1); })}
            >
              <Gift className="mr-1 h-3.5 w-3.5" /> Олгох
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Revoke panel (BADGE-001) ───────────────────────────────────
function RevokePanel({
  users, badges, isPending, onClose, onRevoke,
}: {
  users: BadgeUserOption[];
  badges: BadgeDefItem[];
  isPending: boolean;
  onClose: () => void;
  onRevoke: (userId: string, badgeId: string, reason: string, done: () => void) => void;
}) {
  const [userId, setUserId] = useState("");
  const [badgeId, setBadgeId] = useState("");
  const [reason, setReason] = useState("");

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-semibold">Олгосон цолыг буцаах</p>
      <p className="text-xs text-muted-foreground">
        Буруу олгогдсон цолыг (жишээ нь 0 босгоор) ажилтнаас хасна. Үйлдэл шалтгаантайгаар бүртгэгдэнэ.
        Автомат цол нь ажилтан засварласан босгод үнэхээр хүрвэл дараагийн тооцоогоор дахин олгогдоно.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="revoke-user" className="text-xs">Ажилтан</Label>
          <select id="revoke-user" className={inputCls} value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">— сонгох —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="revoke-badge" className="text-xs">Цол</Label>
          <select id="revoke-badge" className={inputCls} value={badgeId} onChange={(e) => setBadgeId(e.target.value)}>
            <option value="">— сонгох —</option>
            {badges.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="revoke-reason" className="text-xs">Шалтгаан</Label>
        <Input id="revoke-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Яагаад буцааж байгаа вэ?" />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onClose} disabled={isPending}>Хаах</Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={isPending || !userId || !badgeId || !reason.trim()}
          onClick={() => onRevoke(userId, badgeId, reason, () => { setUserId(""); setBadgeId(""); setReason(""); })}
        >
          <Undo2 className="mr-1 h-3.5 w-3.5" /> Буцаах
        </Button>
      </div>
    </div>
  );
}

// ── Create panel (manual only) ─────────────────────────────────
type NewTier = { name: string; color: string; icon: string; threshold: string };

function CreatePanel({
  isPending, onClose, onCreate,
}: {
  isPending: boolean;
  onClose: () => void;
  onCreate: (
    data: { name: string; description?: string; icon?: string; tiers: { name: string; color: string; icon?: string; threshold: number }[] },
    done: () => void,
  ) => void;
}) {
  const initialTier = (): NewTier => ({ name: "Шилдэг", color: TIER_COLORS[2].value, icon: "Crown", threshold: "0" });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Trophy");
  const [tiers, setTiers] = useState<NewTier[]>([initialTier()]);

  function addTier() {
    if (tiers.length >= 4) return;
    setTiers((prev) => [...prev, { name: "", color: TIER_COLORS[prev.length % 4].value, icon: "", threshold: "0" }]);
  }
  function removeTier(i: number) {
    setTiers((prev) => prev.filter((_, idx) => idx !== i));
  }
  function patchTier(i: number, patch: Partial<NewTier>) {
    setTiers((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  }

  function submit() {
    if (!name.trim()) { toast.error("Нэр оруулна уу."); return; }
    if (tiers.some((t) => !t.name.trim())) { toast.error("Түвшний нэр дутуу."); return; }
    onCreate(
      {
        name: name.trim(),
        description: description.trim() || undefined,
        icon: icon.trim() || undefined,
        tiers: tiers.map((t) => ({ name: t.name.trim(), color: t.color, icon: t.icon.trim() || undefined, threshold: Number(t.threshold) || 0 })),
      },
      () => { setName(""); setDescription(""); setIcon("Trophy"); setTiers([initialTier()]); onClose(); },
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-semibold">Шинэ гар цол</p>
      <p className="text-xs text-muted-foreground">Зөвхөн гараар олгодог цол үүсгэнэ (автомат метрик кодод тогтмол).</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Нэр *</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Оны шилдэг ажилтан" />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-center gap-1">
            <Label className="text-xs">Харах</Label>
            <BadgeMedal
              coreIcon={icon}
              tierIcon={tiers[tiers.length - 1]?.icon}
              tierLevel={tiers.length}
              color={tiers[tiers.length - 1]?.color ?? "var(--badge-gold)"}
              size="lg"
            />
          </div>
          <div className="flex-1 space-y-1">
            <Label className="text-xs">Цөм icon</Label>
            <IconPicker value={icon} onChange={setIcon} names={BADGE_CORE_ICON_NAMES} allowEmoji />
          </div>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Тайлбар</Label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs">Түвшин</Label>
          <Button size="sm" variant="ghost" onClick={addTier} disabled={tiers.length >= 4} className="h-7 gap-1 text-xs">
            <Plus className="h-3 w-3" /> Түвшин нэмэх
          </Button>
        </div>
        {tiers.map((t, i) => (
          <div key={i} className="flex items-center gap-2 rounded-lg border border-border p-2">
            <BadgeMedal coreIcon={icon} tierIcon={t.icon} tierLevel={i + 1} color={t.color} size="sm" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex items-center gap-2">
                <Input value={t.name} onChange={(e) => patchTier(i, { name: e.target.value })} placeholder="Түвшний нэр" className="flex-1" maxLength={100} />
                <TierColorPicker value={t.color} onChange={(v) => patchTier(i, { color: v })} />
              </div>
              <IconPicker value={t.icon} onChange={(v) => patchTier(i, { icon: v })} names={BADGE_TIER_ICON_NAMES} allowEmpty />
            </div>
            {tiers.length > 1 && (
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" onClick={() => removeTier(i)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
        <Button size="sm" onClick={submit} disabled={isPending || !name.trim()}>
          {isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
          Үүсгэх
        </Button>
      </div>
    </div>
  );
}
