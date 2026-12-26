"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_PUSH_PREFERENCES, PUSH_CATEGORIES, PUSH_CATEGORY_LABELS, type PushPreferences } from "@/lib/push/rules";
import { disablePush, enablePush, isPushOn, pushSupport, type PushSupport } from "@/lib/pwa/push";
import { savePushPreferences, sendTestPush } from "@/server/actions/push";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const nothing = () => () => {};

function HourSelect({ label, value, onChange, disabled }: { label: string; value: number; onChange: (h: number) => void; disabled: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 rounded-lg border border-input bg-background px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring md:h-9 md:text-sm">
        {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
      </select>
    </label>
  );
}

export function PushSettings({ userId, publicKey, initial }: { userId: string; publicKey: string; initial: PushPreferences }) {
  const support = useSyncExternalStore<PushSupport | "loading">(nothing, pushSupport, () => "loading");
  const startedOn = useSyncExternalStore(nothing, () => isPushOn(userId), () => false);
  const [changed, setChanged] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();
  const on = changed ?? startedOn;
  const quiet = prefs.quietFrom !== null && prefs.quietTo !== null ? { from: prefs.quietFrom, to: prefs.quietTo } : null;

  const save = (next: PushPreferences) => {
    const before = prefs;
    setPrefs(next);
    start(async () => {
      const q = next.quietFrom !== null && next.quietTo !== null ? { from: next.quietFrom, to: next.quietTo } : null;
      const res = await savePushPreferences({ muted: next.muted, quiet: q }).catch(() => ({ ok: false as const, error: "Хадгалж чадсангүй. Дахин оролдоно уу." }));
      if (!res.ok) { setPrefs(before); toast.error(res.error); }
    });
  };
  const toggle = () => start(async () => {
    if (on) { await disablePush(); setChanged(false); toast.success("Энэ төхөөрөмжид мэдэгдэл ирэхгүй."); return; }
    const res = await enablePush(userId, publicKey);
    if (!res.ok) { toast.error(res.error); return; }
    setChanged(true);
    toast.success("Мэдэгдэл асаалттай боллоо.");
  });

  return (
    <div className="space-y-6">
      <section aria-labelledby="push-device" className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 id="push-device" className="font-medium">Энэ төхөөрөмж</h2>
        {support === "none" && <p className="text-sm text-muted-foreground">Энэ browser эсвэл хаяг дээр мэдэгдэл ажиллахгүй. Системийн албан хаягаар (https) орно уу.</p>}
        {support === "install" && <p className="text-sm text-muted-foreground">iPhone дээр эхлээд <Link href="/install" className="text-primary underline">апп-аа суулгаад</Link>, дэлгэцийн дүрсээр нээж энэ хуудсанд дахин орно.</p>}
        {support === "denied" && <p className="text-sm text-muted-foreground">Та өмнө нь татгалзсан байна. Утасны тохиргооноос TaskFlow-ийн мэдэгдлийг (Notifications) зөвшөөрөөд, хуудсаа дахин нээнэ үү.</p>}
        {support === "ready" && (
          <>
            <p className="text-sm text-muted-foreground">{on ? "Мэдэгдэл асаалттай. Системээс гарахад өөрөө унтарна." : "Систем хаалттай үед ч шинэ мэдэгдэл ирнэ. Түгжээтэй дэлгэцэд зөвхөн гарчиг харагдана."}</p>
            <div className="flex flex-wrap gap-2">
              <Button className="h-11 md:h-9" variant={on ? "outline" : "default"} disabled={pending} onClick={toggle}>{on ? "Унтраах" : "Мэдэгдэл асаах"}</Button>
              {on && <Button className="h-11 md:h-9" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await sendTestPush(); if (r.ok) toast.success("Илгээлээ. Удахгүй ирнэ."); else toast.error(r.error); })}>Туршиж үзэх</Button>}
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="push-kinds" className="rounded-xl border border-border bg-card p-5">
        <h2 id="push-kinds" className="font-medium">Ямар мэдэгдэл авах</h2>
        <p className="mt-1 text-sm text-muted-foreground">Унтраасан төрөл нь зөвхөн утсанд ирэхгүй. Системийн «Мэдэгдлүүд» хэсэгт хэвээр байна.</p>
        <ul className="mt-3 divide-y divide-border">
          {PUSH_CATEGORIES.map((c) => (
            <li key={c} className="flex min-h-14 items-center justify-between gap-4 py-2">
              <label htmlFor={`push-${c}`} className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{PUSH_CATEGORY_LABELS[c].label}</span>
                <span className="block text-xs text-muted-foreground">{PUSH_CATEGORY_LABELS[c].hint}</span>
              </label>
              <Switch id={`push-${c}`} checked={!prefs.muted.includes(c)} disabled={pending}
                onCheckedChange={(v) => save({ ...prefs, muted: v ? prefs.muted.filter((m) => m !== c) : [...prefs.muted, c] })} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="push-quiet" className="space-y-3 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="push-quiet-on" className="min-w-0 flex-1">
            <span id="push-quiet" className="block font-medium">Амрах цаг</span>
            <span className="block text-sm text-muted-foreground">Энэ хооронд утсанд мэдэгдэл ирэхгүй, дараа нь ч нөхөж ирэхгүй. Системээс харна.</span>
          </label>
          <Switch id="push-quiet-on" checked={quiet !== null} disabled={pending}
            onCheckedChange={(v) => save({ ...prefs, quietFrom: v ? DEFAULT_PUSH_PREFERENCES.quietFrom : null, quietTo: v ? DEFAULT_PUSH_PREFERENCES.quietTo : null })} />
        </div>
        {quiet && (
          <div className="flex flex-wrap gap-4">
            <HourSelect label="Эхлэх" value={quiet.from} disabled={pending} onChange={(h) => save({ ...prefs, quietFrom: h })} />
            <HourSelect label="Дуусах" value={quiet.to} disabled={pending} onChange={(h) => save({ ...prefs, quietTo: h })} />
          </div>
        )}
      </section>
    </div>
  );
}
