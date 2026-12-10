"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Plus, Users, Hash, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { inputClass, DataCardField } from "@/components/shared";
import {
  setMaxConcurrent,
  addConflictPair,
  removeConflictPair,
} from "@/server/actions/leave-rules";
import type { OverlapRulesData, UnitEmployeeOption } from "@/server/actions/leave-rules";

interface Props {
  units:           Array<{ id: string; name: string }>;
  selectedUnitId:  string | null;
  rules:           OverlapRulesData | null;
  employees:       UnitEmployeeOption[];
}

export function OverlapRulesClient({ units, selectedUnitId, rules, employees }: Props) {
  const router = useRouter();

  // ── Max concurrent form ─────────────────────────────────────────
  const [maxValue, setMaxValue]     = useState<string>(rules?.maxConcurrent?.toString() ?? "");
  const [maxError, setMaxError]     = useState<string | null>(null);
  const [isPendingMax, startMax]    = useTransition();

  function handleUnitChange(unitId: string) {
    if (!unitId) { router.push("/leave?tab=settings"); return; }
    router.push(`/leave?tab=settings&unitId=${unitId}`);
  }

  function handleSaveMax(e: FormEvent) {
    e.preventDefault();
    setMaxError(null);
    startMax(async () => {
      const result = await setMaxConcurrent({
        orgUnitId:     selectedUnitId!,
        maxConcurrent: maxValue === "" ? null : maxValue,
      });
      if (!result.ok) { setMaxError(result.error); return; }
      toast.success("Дээд хязгаар хадгалагдлаа.");
      router.refresh();
    });
  }

  // ── Add conflict pair form ──────────────────────────────────────
  const [profileId1, setProfileId1] = useState("");
  const [profileId2, setProfileId2] = useState("");
  const [pairNote, setPairNote]     = useState("");
  const [addError, setAddError]     = useState<string | null>(null);
  const [isPendingAdd, startAdd]    = useTransition();

  function handleAddPair(e: FormEvent) {
    e.preventDefault();
    if (!profileId1 || !profileId2) {
      setAddError("Хоёр ажилтаныг сонгоно уу.");
      return;
    }
    if (profileId1 === profileId2) {
      setAddError("Адил ажилтан сонгох боломжгүй.");
      return;
    }
    setAddError(null);
    startAdd(async () => {
      const result = await addConflictPair({
        orgUnitId: selectedUnitId!,
        profileId1,
        profileId2,
        note: pairNote || undefined,
      });
      if (!result.ok) { setAddError(result.error); return; }
      toast.success("Зөрчилдөх хос нэмэгдлээ.");
      setProfileId1(""); setProfileId2(""); setPairNote("");
      router.refresh();
    });
  }

  // ── Remove pair ─────────────────────────────────────────────────
  const [removing, setRemoving] = useState<string | null>(null);

  async function handleRemovePair(id: string) {
    setRemoving(id);
    try {
      const result = await removeConflictPair(id);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Устгагдлаа.");
      router.refresh();
    } finally {
      setRemoving(null);
    }
  }

  // Устгах товч — хүснэгт ба картад ижил.
  function renderRemoveBtn(pair: { id: string }) {
    return (
      <button
        onClick={() => handleRemovePair(pair.id)}
        disabled={removing === pair.id}
        className="rounded p-1 text-muted-foreground hover:text-danger-emphasis hover:bg-destructive/10 disabled:opacity-50 transition-colors"
        title="Устгах"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    );
  }

  // ── Render ──────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Unit selector */}
      <div>
        <label htmlFor="overlap-unit" className="block text-sm font-medium text-foreground mb-1.5">Нэгж сонгох</label>
        <select
          id="overlap-unit"
          value={selectedUnitId ?? ""}
          onChange={(e) => handleUnitChange(e.target.value)}
          className={inputClass + " w-full"}
        >
          <option value="">— Нэгж сонгоно уу —</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
      </div>

      {!selectedUnitId && (
        <p className="text-sm text-muted-foreground">Нэгж сонгосны дараа дүрмийг харах болон засах боломжтой.</p>
      )}

      {selectedUnitId && rules && (
        <>
          {/* Max concurrent */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Hash className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Зэрэг амрах дээд тоо</h2>
            </div>
            <p className="text-xs text-muted-foreground -mt-1">
              Нэгжид нэгэн зэрэг зөвшөөрөгдөж болох амралтын тоо. Хоосон орхивол хязгааргүй.
            </p>
            <form onSubmit={handleSaveMax} className="flex items-end gap-3">
              <div className="flex-1">
                <input
                  aria-label="Зэрэг амрах дээд тоо"
                  aria-invalid={maxError ? true : undefined}
                  aria-describedby={maxError ? "overlap-max-error" : undefined}
                  type="number"
                  min={1}
                  step={1}
                  value={maxValue}
                  onChange={(e) => setMaxValue(e.target.value)}
                  placeholder="Хоосон = хязгааргүй"
                  className={inputClass + " w-full"}
                  disabled={isPendingMax}
                />
              </div>
              <button
                type="submit"
                disabled={isPendingMax}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isPendingMax ? "Хадгалж байна..." : "Хадгалах"}
              </button>
            </form>
            {maxError && (
              <p id="overlap-max-error" role="alert" className="text-sm text-danger-emphasis">{maxError}</p>
            )}
            {rules.maxConcurrent !== null ? (
              <p className="text-xs text-muted-foreground">
                Одоогийн тохиргоо:{" "}
                <span className="font-semibold text-foreground">{rules.maxConcurrent} хүн</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Одоогийн тохиргоо: <span className="font-semibold text-foreground">хязгааргүй</span></p>
            )}
          </section>

          {/* Conflict pairs */}
          <section className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Зөрчилдөх хос</h2>
            </div>
            <p className="text-xs text-muted-foreground -mt-1">
              Эдгээр хосууд нэгэн зэрэг амарвал анхааруулга гарна (хориглохгүй).
            </p>

            {rules.conflictPairs.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Зөрчилдөх хос бүртгэлгүй байна.
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border">
                {/* Mobile: карт (<md) */}
                <div className="md:hidden divide-y divide-border">
                  {rules.conflictPairs.map((pair) => (
                    <div key={pair.id} className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">{pair.name1} ↔ {pair.name2}</p>
                        {renderRemoveBtn(pair)}
                      </div>
                      <div className="mt-1 border-t border-border pt-1">
                        <DataCardField label="Тэмдэглэл">{pair.note ?? "—"}</DataCardField>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Хүснэгт (md-с дээш) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="px-3 py-2 text-left font-medium text-muted-foreground">Ажилтан 1</th>
                        <th className="px-3 py-2 text-left font-medium text-muted-foreground">Ажилтан 2</th>
                        <th className="px-3 py-2 text-left font-medium text-muted-foreground">Тэмдэглэл</th>
                        <th className="px-3 py-2 w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rules.conflictPairs.map((pair) => (
                        <tr key={pair.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2 font-medium text-foreground">{pair.name1}</td>
                          <td className="px-3 py-2 font-medium text-foreground">{pair.name2}</td>
                          <td className="px-3 py-2 text-muted-foreground text-xs">{pair.note ?? "—"}</td>
                          <td className="px-3 py-2">{renderRemoveBtn(pair)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Add pair form */}
            <form onSubmit={handleAddPair} className="space-y-3 pt-2 border-t border-border">
              <p className="text-xs font-medium text-foreground">Шинэ хос нэмэх</p>
              {employees.length < 2 ? (
                <p className="text-xs text-muted-foreground">Нэгжид хамгийн багадаа 2 ажилтан байх ёстой.</p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="overlap-p1" className="block text-xs text-muted-foreground mb-1">Ажилтан 1</label>
                      <select
                        id="overlap-p1"
                        value={profileId1}
                        onChange={(e) => setProfileId1(e.target.value)}
                        className={inputClass + " w-full"}
                        disabled={isPendingAdd}
                      >
                        <option value="">— Сонгоно уу —</option>
                        {employees
                          .filter((e) => e.profileId !== profileId2)
                          .map((e) => (
                            <option key={e.profileId} value={e.profileId}>{e.name}</option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="overlap-p2" className="block text-xs text-muted-foreground mb-1">Ажилтан 2</label>
                      <select
                        id="overlap-p2"
                        value={profileId2}
                        onChange={(e) => setProfileId2(e.target.value)}
                        className={inputClass + " w-full"}
                        disabled={isPendingAdd}
                      >
                        <option value="">— Сонгоно уу —</option>
                        {employees
                          .filter((e) => e.profileId !== profileId1)
                          .map((e) => (
                            <option key={e.profileId} value={e.profileId}>{e.name}</option>
                          ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="overlap-note" className="block text-xs text-muted-foreground mb-1">Тэмдэглэл (заавал биш)</label>
                    <input
                      id="overlap-note"
                      type="text"
                      value={pairNote}
                      onChange={(e) => setPairNote(e.target.value)}
                      maxLength={200}
                      placeholder="Шалтгаан, тайлбар..."
                      className={inputClass + " w-full"}
                      disabled={isPendingAdd}
                    />
                  </div>
                  {addError && (
                    <p role="alert" className="text-sm text-danger-emphasis">{addError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={isPendingAdd || !profileId1 || !profileId2}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:border-primary hover:text-primary disabled:opacity-50 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isPendingAdd ? "Нэмж байна..." : "Хос нэмэх"}
                  </button>
                </>
              )}
            </form>
          </section>
        </>
      )}
    </div>
  );
}
