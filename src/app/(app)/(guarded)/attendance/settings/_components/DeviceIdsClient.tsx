"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared";
import { setDeviceUser } from "@/server/actions/attendance-admin";
import type { DeviceUserRow } from "@/lib/attendance/admin";

function Row({ row }: { row: DeviceUserRow }) {
  const [value, setValue] = useState(row.deviceUserId ?? "");
  const [saved, setSaved] = useState(row.deviceUserId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dirty = value.trim() !== saved;

  function save() {
    setError(null);
    start(async () => {
      const res = await setDeviceUser(row.userId, value.trim() === "" ? null : value.trim());
      if (res.ok) { setSaved(value.trim()); toast.success("Төхөөрөмжийн ID хадгалагдлаа."); }
      else setError(res.fieldErrors?.deviceUserId ?? res.error);
    });
  }

  return (
    <tr className="border-t border-border">
      <td className="py-2 pr-3 text-sm">{row.name}</td>
      <td className="py-2 pr-3">
        <Input aria-label={`${row.name} — төхөөрөмжийн ID`} className="w-40" value={value} maxLength={64}
          onChange={(e) => { setValue(e.target.value); setError(null); }} />
        {error && <p role="alert" className="mt-1 text-xs text-danger-emphasis">{error}</p>}
      </td>
      <td className="py-2">
        <Button size="sm" variant="outline" onClick={save} disabled={!dirty || pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Хадгалах
        </Button>
      </td>
    </tr>
  );
}

export function DeviceIdsClient({ initial }: { initial: DeviceUserRow[] }) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? initial.filter((r) => r.name.toLowerCase().includes(s) || (r.deviceUserId ?? "").toLowerCase().includes(s)) : initial;
  }, [initial, q]);

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="dev-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="dev-h" className="font-medium">Төхөөрөмжийн ID</h2>
          <p className="text-xs text-muted-foreground">Цаг бүртгэх төхөөрөмж дээрх ажилтны ID-г системийн ажилтантай холбоно (файл импортод хэрэгтэй).</p>
        </div>
        <Input aria-label="Хайх" placeholder="Нэр, ID хайх" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Ажилтан олдсонгүй" description="Хайлтын утгыг өөрчилнө үү." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-xs text-muted-foreground">
              <tr><th className="pb-2 font-medium">Ажилтан</th><th className="pb-2 font-medium">Төхөөрөмжийн ID</th><th className="pb-2" /></tr>
            </thead>
            <tbody>{rows.map((r) => <Row key={r.userId} row={r} />)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
