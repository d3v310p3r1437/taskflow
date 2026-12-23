"use client";

import { inputClass } from "@/components/shared";
import { MODULES, type ModuleKey } from "@/lib/modules/registry";
import { MODULE_GROUP_LABELS, MODULE_GROUP_ORDER, moduleWarnings } from "@/lib/modules/groups";
import { CUSTOM_PRESET_LABEL, MODULE_PRESETS, disabledModulesOf, presetFor } from "@/lib/modules/presets";

/** Create form only: pick a starting module set, then adjust single modules. */
export function ModulePresetPicker({ disabled, onChange }: { disabled: ModuleKey[]; onChange: (next: ModuleKey[]) => void }) {
  const off = new Set(disabled);
  const enabled = new Set(MODULES.map((x) => x.key).filter((k) => !off.has(k)));
  const warnings = moduleWarnings(enabled);
  const current = presetFor(disabled);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="modulePreset" className="text-sm font-medium text-foreground">Модулийн багц</label>
        <select
          id="modulePreset"
          className={inputClass}
          value={current?.key ?? "custom"}
          onChange={(e) => {
            const preset = MODULE_PRESETS.find((p) => p.key === e.target.value);
            if (preset) onChange(disabledModulesOf(preset.modules));
          }}
        >
          {MODULE_PRESETS.map((p) => (
            <option key={p.key} value={p.key}>{p.label} ({p.modules.length})</option>
          ))}
          {!current && <option value="custom">{CUSTOM_PRESET_LABEL} ({enabled.size})</option>}
        </select>
        <p className="text-xs text-muted-foreground">
          Эхлэлийн сонголт. Доорх модулиудыг нэмж, хасаж болно; дараа нь «Модулиуд» хуудаснаас өөрчилнө.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        {MODULE_GROUP_ORDER.map((group) => (
          <fieldset key={group}>
            <legend className="mb-2 text-xs font-semibold text-muted-foreground">{MODULE_GROUP_LABELS[group]}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {MODULES.filter((x) => x.group === group).map((x) => (
                <div key={x.key}>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={enabled.has(x.key)}
                      onChange={(e) => onChange(e.target.checked ? disabled.filter((k) => k !== x.key) : [...disabled, x.key])}
                      className="h-4 w-4 rounded border-input accent-primary"
                    />
                    {x.label}
                  </label>
                  {warnings.has(x.key) && <p className="ml-6 mt-0.5 text-xs text-warning-emphasis">{warnings.get(x.key)}</p>}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </div>
  );
}
