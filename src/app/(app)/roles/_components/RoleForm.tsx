"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { roleFormSchema, type RoleFormValues } from "@/lib/validators/roles";
import { createRole, updateRole } from "@/server/actions/roles";

interface RoleData {
  id: string;
  name: string;
  description: string | null;
}

interface Props {
  role?: RoleData;
}

export function RoleForm({ role }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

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
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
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
