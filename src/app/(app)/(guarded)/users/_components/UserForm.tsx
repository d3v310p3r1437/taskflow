"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Upload, X, Info } from "lucide-react";
import { useForm, FormProvider, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { Switch } from "@/components/ui/switch";
import { userFormSchema } from "@/lib/validators/users";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { m } from "@/lib/validators/messages";
import { createUser, updateUser } from "@/server/actions/users";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

// UI-д нэгдсэн схем: initialPassword нь create горимд шаардлагатай
const uiSchema = userFormSchema
  .extend({
    initialPassword: z.string().optional(),
    organizationId: z.string().optional(),
  })
  .superRefine((d, ctx) => {
    // Монгол: register заавал + формат (эндээс төрсөн огноо/хүйс тодорхойлно)
    if (!d.isForeign) {
      if (!d.registerNo) {
        ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.required });
      } else if (!REGISTER_NO_REGEX.test(d.registerNo)) {
        ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.registerNo });
      }
    }
  });
type UiValues = z.output<typeof uiSchema>;

interface OrgOption {
  id: string;
  name: string;
}

interface UserData {
  id: string;
  organizationId: string | null;
  lastName: string;
  firstName: string;
  registerNo: string | null;
  isForeign?: boolean | null;
  foreignDocumentNumber?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  phone: string | null;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
}

interface UserFormProps {
  user?: UserData;
  isSuperAdmin?: boolean;
  organizations?: OrgOption[];
}

export function UserForm({ user, isSuperAdmin = false, organizations = [] }: UserFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(user?.avatarUrl ?? null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);

  const isEdit = !!user;

  const form = useForm<UiValues>({
    resolver: zodResolver(uiSchema) as Resolver<UiValues>,
    defaultValues: {
      lastName:        user?.lastName        ?? "",
      firstName:       user?.firstName       ?? "",
      isForeign:       user?.isForeign       ?? false,
      registerNo:      user?.registerNo      ?? "",
      foreignDocumentNumber: user?.foreignDocumentNumber ?? "",
      gender:          (user?.gender as "male" | "female" | undefined) ?? "",
      birthDate:       user?.birthDate       ?? "",
      phone:           user?.phone           ?? "",
      email:           user?.email           ?? "",
      isActive:        user?.isActive        ?? true,
      initialPassword: "",
      organizationId:  user?.organizationId  ?? "",
    },
  });

  const isForeign = form.watch("isForeign");

  // Монгол/Гадаад солих — register/баримтын дугаарыг цэвэрлэнэ
  function handleCitizenshipSwitch(next: boolean) {
    form.setValue("isForeign", next, { shouldDirty: true });
    if (next) {
      form.setValue("registerNo", "", { shouldDirty: true });
    } else {
      form.setValue("foreignDocumentNumber", "", { shouldDirty: true });
    }
    form.clearErrors(["registerNo", "foreignDocumentNumber"]);
  }

  function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setRemoveAvatar(false);
    setAvatarPreview(URL.createObjectURL(file));
  }

  function handleRemoveAvatar() {
    setAvatarFile(null);
    setAvatarPreview(null);
    setRemoveAvatar(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleRegisterNoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.toUpperCase();
    form.setValue("registerNo", val, { shouldValidate: false });
    // Регистр бүрэн бол хүйс, төрсөн огноог автоматаар бөглөнө
    if (val.length === 10) {
      const parsed = parseRegisterNo(val);
      if (parsed) {
        form.setValue("gender", parsed.gender, { shouldDirty: true });
        form.setValue("birthDate", toDateInputValue(parsed.birthDate), { shouldDirty: true });
      }
    }
  }

  function onSubmit(values: UiValues) {
    // Client-side password validation for create
    if (!isEdit && (!values.initialPassword || values.initialPassword.length < 8)) {
      form.setError("initialPassword", { message: m.min(8) });
      return;
    }
    // Client-side org validation for super-admin
    if (isSuperAdmin && !values.organizationId) {
      form.setError("organizationId", { message: "Байгууллага сонгоно уу." });
      return;
    }

    setServerError(null);
    const fd = new FormData();
    fd.append("lastName",   values.lastName);
    fd.append("firstName",  values.firstName);
    fd.append("isForeign",  values.isForeign ? "true" : "false");
    fd.append("registerNo", values.registerNo ?? "");
    fd.append("foreignDocumentNumber", values.foreignDocumentNumber ?? "");
    fd.append("gender",     values.gender ?? "");
    fd.append("birthDate",  values.birthDate ?? "");
    fd.append("email",      values.email);
    fd.append("isActive",   String(values.isActive));
    if (values.phone)            fd.append("phone", values.phone);
    if (values.initialPassword)  fd.append("initialPassword", values.initialPassword);
    if (isSuperAdmin && values.organizationId) fd.append("organizationId", values.organizationId);
    if (avatarFile)              fd.append("avatar", avatarFile);
    if (removeAvatar)            fd.append("removeAvatar", "true");

    startTransition(async () => {
      const result = isEdit
        ? await updateUser(user!.id, fd)
        : await createUser(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof UiValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/users");
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">

        {/* Avatar */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">Профайл зураг</span>
          <div className="flex items-center gap-3">
            {avatarPreview ? (
              <div className="relative h-16 w-16 overflow-hidden rounded-full border border-border">
                <Image src={avatarPreview} alt="avatar" fill className="object-cover" unoptimized />
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="absolute right-0 top-0 rounded-full bg-background/80 p-0.5 text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-border bg-muted">
                <Upload className="h-5 w-5 text-muted-foreground" />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                {avatarPreview ? "Сольх" : "Зураг оруулах"}
              </button>
              <span className="text-xs text-muted-foreground">PNG, JPG • Дээд тал 2 MB</span>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleAvatarChange}
          />
        </div>

        {/* Organization — super-admin only */}
        {isSuperAdmin && (
          <FormField name="organizationId" label="Байгууллага" required>
            <select id="organizationId" {...form.register("organizationId")} className={inputClass}>
              <option value="">— Байгууллага сонгох —</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>{org.name}</option>
              ))}
            </select>
          </FormField>
        )}

        {/* Name row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField name="lastName" label="Овог" required>
            <input id="lastName" {...form.register("lastName")} placeholder="Дорж" className={inputClass} />
          </FormField>
          <FormField name="firstName" label="Нэр" required>
            <input id="firstName" {...form.register("firstName")} placeholder="Болд" className={inputClass} />
          </FormField>
        </div>

        {/* Иргэний төрөл — Монгол / Гадаад */}
        <div>
          <span className="mb-1.5 block text-sm font-medium text-foreground">Иргэний төрөл</span>
          <div className="inline-flex items-center gap-2.5">
            <span className={`text-sm font-medium transition-colors ${!isForeign ? "text-primary" : "text-muted-foreground"}`}>
              Монгол
            </span>
            <Switch id="isForeign" aria-label="Гадаад иргэн" checked={isForeign} onCheckedChange={handleCitizenshipSwitch} />
            <span className={`text-sm font-medium transition-colors ${isForeign ? "text-primary" : "text-muted-foreground"}`}>
              Гадаад
            </span>
          </div>
        </div>

        {/* Register No / Foreign document */}
        {!isForeign ? (
          <FormField
            key="registerNo"
            name="registerNo"
            label="Регистрийн дугаар"
            required
            hint="Жишээ: УБ95123456 (2 том кирилл үсэг + 8 цифр)"
          >
            <input
              id="registerNo"
              value={form.watch("registerNo") ?? ""}
              onChange={handleRegisterNoChange}
              onBlur={() => form.trigger("registerNo")}
              placeholder="УБ95123456"
              maxLength={10}
              className={`${inputClass} font-mono uppercase`}
            />
          </FormField>
        ) : (
          <FormField
            key="foreignDocumentNumber"
            name="foreignDocumentNumber"
            label="Гадаад иргэний баримт бичгийн дугаар"
            hint="Паспорт эсвэл бусад баримтын дугаар (заавал биш)."
          >
            <input
              id="foreignDocumentNumber"
              {...form.register("foreignDocumentNumber")}
              placeholder="Паспортын дугаар..."
              className={inputClass}
            />
          </FormField>
        )}

        {/* Гадаад иргэн — регистргүй тул төрсөн огноо/хүйсийг гараар */}
        {isForeign && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField name="birthDate" label="Төрсөн огноо" required>
              <input id="birthDate" type="date" {...form.register("birthDate")} className={inputClass} />
            </FormField>
            <FormField name="gender" label="Хүйс" required>
              <select
                id="gender"
                value={form.watch("gender") ?? ""}
                {...form.register("gender")}
                className={inputClass}
              >
                <option value="">— Сонгох —</option>
                <option value="male">Эрэгтэй</option>
                <option value="female">Эмэгтэй</option>
              </select>
            </FormField>
          </div>
        )}

        {/* Phone */}
        <FormField name="phone" label="Утасны дугаар">
          <input id="phone" {...form.register("phone")} placeholder="99001234" className={inputClass} />
        </FormField>

        {/* Email */}
        <FormField name="email" label="И-мэйл хаяг" required>
          <input id="email" type="email" {...form.register("email")} placeholder="example@mail.com" className={inputClass} />
        </FormField>

        {/* Initial password — create only */}
        {!isEdit && (
          <FormField
            name="initialPassword"
            label="Анхны нууц үг"
            required
            hint="Хэрэглэгч эхний нэвтрэлтэд нууц үгээ солих хэрэгтэй."
          >
            <input
              id="initialPassword"
              type="password"
              {...form.register("initialPassword")}
              placeholder="Хамгийн багадаа 8 тэмдэгт"
              className={inputClass}
            />
          </FormField>
        )}

        {/* Password hint — edit mode */}
        {isEdit && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Нууц үг энд засагдахгүй. Доорх «Нууц үг шинэчлэх» хэсгийг ашиглана уу.</span>
          </div>
        )}

        {/* Is active */}
        <div className="flex items-center gap-3">
          <input
            id="isActive"
            type="checkbox"
            {...form.register("isActive")}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <label htmlFor="isActive" className="text-sm font-medium text-foreground">
            Идэвхтэй хэрэглэгч
          </label>
        </div>

        {serverError && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/users")}
          submitLabel={isEdit ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
