"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { roleFormSchema, type RoleFormValues } from "@/lib/validators/roles";
import { createRole, updateRole } from "@/server/actions/roles";

interface OrgOption { id: string; name: string }

interface RoleData {
  id: string;
  name: string;
  description: string | null;
}

interface Props {
  role?: RoleData;
  isSuperAdmin?: boolean;
  orgs?: OrgOption[];
}

export function RoleForm({ role, isSuperAdmin, orgs = [] }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(orgs[0]?.id ?? "");

  const form = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: {
      name:        role?.name ?? "",
      description: role?.description ?? "",
    },
  });

  function onSubmit(values: RoleFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("name", values.name);
    if (values.description) fd.append("description", values.description);
    if (isSuperAdmin && selectedOrgId) fd.append("organizationId", selectedOrgId);

    startTransition(async () => {
      const result = role
        ? await updateRole(role.id, fd)
        : await createRole(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof RoleFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }

      if (!role && result.data) {
        router.push(`/roles/${result.data.id}/edit`);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">

        {isSuperAdmin && !role && orgs.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              Байгууллага <span className="text-danger-emphasis">*</span>
            </label>
            <select
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className={inputClass}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
        )}

        <FormField name="name" label="Нэр" required>
          <input
            id="name"
            {...form.register("name")}
            placeholder="Жишээ: Хяналтын ажилтан"
            className={inputClass}
          />
        </FormField>

        <FormField name="description" label="Тайлбар">
          <textarea
            id="description"
            {...form.register("description")}
            placeholder="Энэ дүрийн үүрэг, хамрах хүрээ..."
            rows={3}
            className={inputClass}
          />
        </FormField>

        {serverError && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/roles")}
          submitLabel={role ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
