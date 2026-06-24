"use client";

import { useRouter, useSearchParams } from "next/navigation";

interface OrgPickerSelectProps {
  orgs: { id: string; name: string }[];
  currentOrgId: string | null;
  basePath?: string;
}

export function OrgPickerSelect({ orgs, currentOrgId, basePath = "/units" }: OrgPickerSelectProps) {
  const router = useRouter();
  const params = useSearchParams();

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = new URLSearchParams(params.toString());
    next.set("org", e.target.value);
    router.push(`${basePath}?${next.toString()}`);
  }

  return (
    <div className="flex items-center gap-2">
      <label className="text-sm text-muted-foreground whitespace-nowrap">Байгууллага:</label>
      <select
        value={currentOrgId ?? ""}
        onChange={handleChange}
        className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="" disabled>Байгууллага сонгоно уу...</option>
        {orgs.map((org) => (
          <option key={org.id} value={org.id}>{org.name}</option>
        ))}
      </select>
    </div>
  );
}
