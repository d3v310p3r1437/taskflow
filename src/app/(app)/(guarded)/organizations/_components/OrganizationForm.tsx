"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Upload, X } from "lucide-react";
import { useForm, FormProvider, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { orgFormSchema, type OrgFormValues } from "@/lib/validators/organizations";
import { createOrganization, updateOrganization } from "@/server/actions/organizations";
import { ORG_CATEGORIES, ORG_CATEGORY_LABELS } from "@/db/schema/organizations";
import type { ModuleKey } from "@/lib/modules/registry";
import type { Organization } from "@/types";
import { ModulePresetPicker } from "./ModulePresetPicker";

interface OrganizationFormProps {
  /** Pass an existing org to switch to edit mode */
  org?: Organization;
}

export function OrganizationForm({ org }: OrganizationFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  // Create only: modules that start switched off (none = everything on)
  const [disabledModules, setDisabledModules] = useState<ModuleKey[]>([]);

  // Logo state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(org?.logoUrl ?? null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);

  const form = useForm<OrgFormValues>({
    resolver: zodResolver(orgFormSchema),
    defaultValues: {
      name:       org?.name ?? "",
      registerNo: org?.registerNo ?? "",
      brandColor: org?.brandColor ?? "#6366f1",
      category:   org?.category ?? "",
      isActive:   org?.isActive ?? true,
    },
  });

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFile(file);
    setRemoveLogo(false);
    setLogoPreview(URL.createObjectURL(file));
  }

  function handleRemoveLogo() {
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function onSubmit(values: OrgFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("name", values.name);
    if (values.registerNo) fd.append("registerNo", values.registerNo);
    if (values.brandColor) fd.append("brandColor", values.brandColor);
    if (values.category)   fd.append("category", values.category);
    fd.append("isActive", String(values.isActive));
    if (logoFile) fd.append("logo", logoFile);
    if (removeLogo) fd.append("removeLogo", "true");
    if (!org) for (const key of disabledModules) fd.append("disabledModules", key);

    startTransition(async () => {
      const result = org
        ? await updateOrganization(org.id, fd)
        : await createOrganization(fd);

      if (!result.ok) {
        // Surface per-field server errors inline
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors) as [string, string][]) {
            form.setError(field as keyof OrgFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/organizations");
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">
        {/* Name */}
        <FormField name="name" label="Байгууллагын нэр" required>
          <input
            id="name"
            {...form.register("name")}
            placeholder="Жишээ: Монгол Компани ХХК"
            className={inputClass}
          />
        </FormField>

        {/* Register No */}
        <FormField name="registerNo" label="Регистрийн дугаар">
          <input
            id="registerNo"
            {...form.register("registerNo")}
            placeholder="1234567"
            className={inputClass}
          />
        </FormField>

        {/* Ангилал */}
        <FormField name="category" label="Байгууллагын ангилал" hint="Ажлын түүхийн хугацаа тооцоонд ашиглана.">
          <select id="category" {...form.register("category")} className={inputClass}>
            <option value="">— Тодорхойгүй —</option>
            <optgroup label="Төрийн алба">
              {ORG_CATEGORIES.filter(c => ["tut", "tz", "tt", "tu"].includes(c)).map(c => (
                <option key={c} value={c}>{ORG_CATEGORY_LABELS[c]}</option>
              ))}
            </optgroup>
            <optgroup label="Бусад байгуулага">
              {ORG_CATEGORIES.filter(c => !["tut", "tz", "tt", "tu"].includes(c)).map(c => (
                <option key={c} value={c}>{ORG_CATEGORY_LABELS[c]}</option>
              ))}
            </optgroup>
          </select>
        </FormField>

        {/* Logo upload */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">Лого</span>
          <div className="flex items-center gap-3">
            {logoPreview ? (
              <div className="relative h-16 w-16 overflow-hidden rounded-lg border border-border">
                <Image src={logoPreview} alt="лого" fill className="object-cover" unoptimized />
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  className="absolute right-0.5 top-0.5 rounded-full bg-background/80 p-0.5 text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-border bg-muted">
                <Upload className="h-5 w-5 text-muted-foreground" />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                {logoPreview ? "Сольх" : "Зураг оруулах"}
              </button>
              <span className="text-xs text-muted-foreground">PNG, JPG, SVG • Дээд тал 2 MB</span>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleLogoChange}
          />
        </div>

        {/* Brand color — single Controller drives both the picker and the hex text input */}
        <FormField name="brandColor" label="Брэндийн өнгө" hint="Товч, идэвхтэй навигаци, линкэд нөлөөлнө.">
          <Controller
            control={form.control}
            name="brandColor"
            render={({ field }) => (
              <div className="flex items-center gap-3">
                <input
                  aria-label="Брэнд өнгө сонгох"
                  type="color"
                  value={field.value ?? "#6366f1"}
                  onChange={(e) => field.onChange(e.target.value)}
                  onBlur={field.onBlur}
                  className="h-9 w-16 cursor-pointer rounded-lg border border-input bg-background p-0.5"
                />
                <input
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value)}
                  onBlur={field.onBlur}
                  placeholder="#6366f1"
                  className={`${inputClass} w-32`}
                />
              </div>
            )}
          />
        </FormField>

        {/* Is active */}
        <div className="flex items-center gap-3">
          <input
            id="isActive"
            type="checkbox"
            {...form.register("isActive")}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <label htmlFor="isActive" className="text-sm font-medium text-foreground">
            Идэвхтэй байгууллага
          </label>
        </div>

        {!org && <ModulePresetPicker disabled={disabledModules} onChange={setDisabledModules} />}

        {serverError && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/organizations")}
          submitLabel={org ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
