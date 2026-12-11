"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Info } from "lucide-react";
import { FormField, FormActions, inputClass, LocationCombobox, MapLocationPicker } from "@/components/shared";
import { Switch } from "@/components/ui/switch";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { m } from "@/lib/validators/messages";
import { createEmployee, updateEmployee } from "@/server/actions/employees";
import { mongoliaLocations, aimags } from "@/lib/data/mongolia-locations";
import { PENSION_BASIS, PENSION_BASIS_LABELS, PENSION_BASIS_HINTS, normalizePensionBasis } from "@/lib/hr/pension-basis";

// ── Lightweight client schema (strings only, no transforms) ──
const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

const uiSchema = z.object({
  lastName:                 z.string().min(1, m.required),
  firstName:                z.string().min(1, m.required),
  isForeign:                z.boolean().default(false),
  registerNo:               z.string().optional().or(z.literal("")),
  foreignDocumentNumber:    z.string().optional(),
  phone:                    z.string().optional(),
  email:                    z.string().min(1, m.required).email(m.email),
  initialPassword:          z.string().optional(),
  citizenship:              z.string().optional(),
  clanName:                 z.string().optional(),
  gender:                   z.string().optional(),
  birthDate:                z.string().optional(),
  ethnicity:                z.string().optional(),
  birthProvince:            z.string().optional(),
  birthSum:                 z.string().optional(),
  permanentAddress:         z.string().optional(),
  permanentLat:             z.string().optional(),
  permanentLng:             z.string().optional(),
  temporaryAddress:         z.string().optional(),
  phone2:                   z.string().optional(),
  emergencyContactName:     z.string().optional(),
  emergencyContactRelation: z.string().optional(),
  emergencyContactPhone:    z.string().optional(),
  maritalStatus:            z.string().optional(),
  socialInsuranceNo:        z.string().optional(),
  pensionBasis:             z.enum(PENSION_BASIS),
  pensionEligibleDate:      z.string().optional(),
}).superRefine((d, ctx) => {
  if (d.pensionBasis === "5.1.7" && !d.pensionEligibleDate) {
    ctx.addIssue({ code: "custom", path: ["pensionEligibleDate"], message: m.required });
  }
  if (d.isForeign) {
    if (!d.birthDate) ctx.addIssue({ code: "custom", path: ["birthDate"], message: m.required });
    if (!d.gender)    ctx.addIssue({ code: "custom", path: ["gender"],    message: m.required });
  } else {
    if (!d.registerNo) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.required });
    } else if (!REGISTER_NO_REGEX.test(d.registerNo)) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.registerNo });
    }
  }
});
type FormValues = z.output<typeof uiSchema>;

interface EmployeeData {
  id: string;
  lastName: string;
  firstName: string;
  registerNo: string | null;
  isForeign?: boolean | null;
  foreignDocumentNumber?: string | null;
  phone: string | null;
  email: string;
  citizenship: string | null;
  clanName: string | null;
  gender: string | null;
  birthDate: string | null;
  ethnicity: string | null;
  birthProvince: string | null;
  birthSum: string | null;
  permanentAddress: string | null;
  permanentLat: number | null;
  permanentLng: number | null;
  temporaryAddress: string | null;
  phone2: string | null;
  emergencyContactName: string | null;
  emergencyContactRelation: string | null;
  emergencyContactPhone: string | null;
  maritalStatus: string | null;
  socialInsuranceNo: string | null;
  pensionBasis?: string | null;
  pensionEligibleDate?: string | null;
  profileStatus: string | null;
}

interface EmployeeFormProps {
  employee?: EmployeeData;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-b border-border pb-2 mb-4">
      <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">{children}</h3>
    </div>
  );
}

export function EmployeeForm({ employee }: EmployeeFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const isEdit = !!employee;

  // Cascade province → sum options
  const [sumOptions, setSumOptions] = useState<string[]>(
    () => mongoliaLocations[employee?.birthProvince ?? ""] ?? []
  );

  function handleProvinceChange(val: string) {
    form.setValue("birthProvince", val, { shouldDirty: true });
    const newSums = mongoliaLocations[val] ?? [];
    setSumOptions(newSums);
    // Reset sum only when province changes to a different known province
    if (newSums.length > 0) {
      form.setValue("birthSum", "", { shouldDirty: true });
    }
  }

  function handleSumChange(val: string) {
    form.setValue("birthSum", val, { shouldDirty: true });
  }

  const form = useForm<FormValues>({
    resolver: zodResolver(uiSchema) as Resolver<FormValues>,
    defaultValues: {
      lastName:                 employee?.lastName          ?? "",
      firstName:                employee?.firstName         ?? "",
      isForeign:                employee?.isForeign         ?? false,
      registerNo:               employee?.registerNo        ?? "",
      foreignDocumentNumber:    employee?.foreignDocumentNumber ?? "",
      phone:                    employee?.phone             ?? "",
      email:                    employee?.email             ?? "",
      initialPassword:          "",
      citizenship:              employee?.citizenship       ?? "Монгол",
      clanName:                 employee?.clanName          ?? "",
      gender:                   employee?.gender            ?? "",
      birthDate:                employee?.birthDate         ?? "",
      ethnicity:                employee?.ethnicity         ?? "",
      birthProvince:            employee?.birthProvince     ?? "",
      birthSum:                 employee?.birthSum          ?? "",
      permanentAddress:         employee?.permanentAddress  ?? "",
      permanentLat:             employee?.permanentLat != null ? String(employee.permanentLat) : "",
      permanentLng:             employee?.permanentLng != null ? String(employee.permanentLng) : "",
      temporaryAddress:         employee?.temporaryAddress  ?? "",
      phone2:                   employee?.phone2            ?? "",
      emergencyContactName:     employee?.emergencyContactName     ?? "",
      emergencyContactRelation: employee?.emergencyContactRelation ?? "",
      emergencyContactPhone:    employee?.emergencyContactPhone    ?? "",
      maritalStatus:            employee?.maritalStatus     ?? "",
      socialInsuranceNo:        employee?.socialInsuranceNo ?? "",
      pensionBasis:             normalizePensionBasis(employee?.pensionBasis),
      pensionEligibleDate:      employee?.pensionEligibleDate ?? "",
    },
  });

  const isForeign = form.watch("isForeign");
  const pensionBasis = form.watch("pensionBasis");

  // Монгол/Гадаад солих — register/баримтын дугаарыг цэвэрлэнэ, огноо/хүйс хэвээр
  function handleCitizenshipSwitch(next: boolean) {
    if (next === isForeign) return;
    form.setValue("isForeign", next, { shouldDirty: true });
    if (next) {
      form.setValue("registerNo", "", { shouldDirty: true });
    } else {
      form.setValue("foreignDocumentNumber", "", { shouldDirty: true });
    }
    form.clearErrors(["registerNo", "foreignDocumentNumber", "birthDate", "gender"]);
  }

  // Auto-fill gender + birthDate when register is fully entered
  function handleRegisterChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.toUpperCase();
    form.setValue("registerNo", val, { shouldValidate: false });
    if (val.length === 10) {
      const parsed = parseRegisterNo(val);
      if (parsed) {
        form.setValue("gender", parsed.gender, { shouldDirty: true });
        form.setValue("birthDate", toDateInputValue(parsed.birthDate), { shouldDirty: true });
      }
    }
  }

  function onSubmit(values: FormValues) {
    if (!isEdit && (!values.initialPassword || values.initialPassword.length < 8)) {
      form.setError("initialPassword", { message: m.min(8) });
      return;
    }

    setServerError(null);
    const fd = new FormData();
    const append = (k: string, v: string | undefined | null) => {
      if (v !== undefined && v !== null) fd.append(k, v);
    };

    append("lastName",                 values.lastName);
    append("firstName",                values.firstName);
    append("isForeign",                values.isForeign ? "true" : "false");
    append("registerNo",               values.registerNo);
    append("foreignDocumentNumber",    values.foreignDocumentNumber);
    append("phone",                    values.phone);
    append("email",                    values.email);
    append("citizenship",              values.citizenship);
    append("clanName",                 values.clanName);
    append("gender",                   values.gender);
    append("birthDate",                values.birthDate);
    append("ethnicity",                values.ethnicity);
    append("birthProvince",            values.birthProvince);
    append("birthSum",                 values.birthSum);
    append("permanentAddress",         values.permanentAddress);
    append("permanentLat",             values.permanentLat);
    append("permanentLng",             values.permanentLng);
    append("temporaryAddress",         values.temporaryAddress);
    append("phone2",                   values.phone2);
    append("emergencyContactName",     values.emergencyContactName);
    append("emergencyContactRelation", values.emergencyContactRelation);
    append("emergencyContactPhone",    values.emergencyContactPhone);
    append("maritalStatus",            values.maritalStatus);
    append("socialInsuranceNo",        values.socialInsuranceNo);
    append("pensionBasis",             values.pensionBasis);
    append("pensionEligibleDate",      values.pensionBasis === "5.1.7" ? values.pensionEligibleDate : "");
    if (values.initialPassword) fd.append("initialPassword", values.initialPassword);

    startTransition(async () => {
      const result = isEdit
        ? await updateEmployee(employee!.id, fd)
        : await createEmployee(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof FormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      if (isEdit) {
        router.push("/hr");
        router.refresh();
      } else {
        // Navigate to new employee's profile page — avoids stale router cache for /hr
        router.push(`/hr/${(result as { ok: true; data: { id: string } }).data.id}`);
      }
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-8">

        {/* ── 1. Үндсэн мэдээлэл ─────────────────────────────── */}
        <section>
          <SectionTitle>Үндсэн мэдээлэл</SectionTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="lastName" label="Овог (эцэг/эхийн нэр)" required>
                <input id="lastName" {...form.register("lastName")} placeholder="Дорж" className={inputClass} />
              </FormField>
              <FormField name="firstName" label="Өөрийн нэр" required>
                <input id="firstName" {...form.register("firstName")} placeholder="Болд" className={inputClass} />
              </FormField>
            </div>

            {/* Монгол / Гадаад иргэн сонголт */}
            <div>
              <span className="mb-1.5 block text-sm font-medium text-foreground">Иргэний төрөл</span>
              <div className="inline-flex items-center gap-2.5">
                <span className={`text-sm font-medium transition-colors ${!isForeign ? "text-primary" : "text-muted-foreground"}`}>
                  Монгол
                </span>
                <Switch
                  id="isForeign"
                  aria-label="Гадаад иргэн"
                  checked={isForeign}
                  onCheckedChange={handleCitizenshipSwitch}
                />
                <span className={`text-sm font-medium transition-colors ${isForeign ? "text-primary" : "text-muted-foreground"}`}>
                  Гадаад
                </span>
              </div>
            </div>

            {!isForeign ? (
              <FormField
                key="registerNo"
                name="registerNo"
                label="Регистрийн дугаар"
                required
                hint="Жишээ: УБ95123456 — оруулахад хүйс, төрсөн огноо автоматаар бөглөгдөнө"
              >
                <input
                  id="registerNo"
                  value={form.watch("registerNo") ?? ""}
                  onChange={handleRegisterChange}
                  onBlur={() => form.trigger("registerNo")}
                  placeholder="УБ95123456"
                  maxLength={10}
                  className={`${inputClass} font-mono uppercase`}
                />
              </FormField>
            ) : (
              <>
                <FormField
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
                {/* Гадаад иргэн — регистргүй тул огноо/хүйсийг гараар */}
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
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="email" label="И-мэйл хаяг" required>
                <input id="email" type="email" {...form.register("email")} placeholder="example@mail.com" className={inputClass} />
              </FormField>
              <FormField name="phone" label="Утасны дугаар (үндсэн)">
                <input id="phone" {...form.register("phone")} placeholder="99001234" className={inputClass} />
              </FormField>
            </div>

            {!isEdit && (
              <FormField name="initialPassword" label="Анхны нууц үг" required hint="Хэрэглэгч эхний нэвтрэлтэд солих хэрэгтэй.">
                <input
                  id="initialPassword"
                  type="password"
                  {...form.register("initialPassword")}
                  placeholder="Хамгийн багадаа 8 тэмдэгт"
                  className={inputClass}
                />
              </FormField>
            )}
            {isEdit && (
              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Нууц үг энд засах боломжгүй. Хэрэглэгч өөрийн профайлаас солих боломжтой.</span>
              </div>
            )}
          </div>
        </section>

        {/* ── 2. Хувийн мэдээлэл ─────────────────────────────── */}
        <section>
          <SectionTitle>Хувийн мэдээлэл</SectionTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="clanName" label="Ургийн овог">
                <input id="clanName" {...form.register("clanName")} placeholder="Боржигон" className={inputClass} />
              </FormField>
              <FormField name="citizenship" label="Иргэншил">
                <input id="citizenship" {...form.register("citizenship")} placeholder="Монгол" className={inputClass} />
              </FormField>
            </div>

            {/* Монгол үед энд харагдана (регистрээс автоматаар бөглөгдөнө).
                Гадаад үед дээрх foreign блокт гараар оруулна. */}
            {!isForeign && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField name="gender" label="Хүйс">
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
                <FormField name="birthDate" label="Төрсөн огноо">
                  <input id="birthDate" type="date" {...form.register("birthDate")} className={inputClass} />
                </FormField>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="ethnicity" label="Үндэс угсаа">
                <input id="ethnicity" {...form.register("ethnicity")} placeholder="Халх" className={inputClass} />
              </FormField>
              <FormField name="maritalStatus" label="Гэрлэлтийн байдал">
                <select id="maritalStatus" {...form.register("maritalStatus")} className={inputClass}>
                  <option value="">— Сонгох —</option>
                  <option value="single">Гэрлээгүй</option>
                  <option value="married">Гэрлэсэн</option>
                  <option value="other">Бусад</option>
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="socialInsuranceNo" label="НДД дугаар">
                <input id="socialInsuranceNo" {...form.register("socialInsuranceNo")} className={inputClass} />
              </FormField>
            </div>

            {/* RM-05: хөнгөлөлттэй тэтгэврийн нас (2023 оны хууль, 5.1) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                name="pensionBasis"
                label="Тэтгэврийн үндэслэл"
                hint={`${PENSION_BASIS_HINTS[pensionBasis]} Нийгмийн даатгалын баримтаар баталгаажсан бол сонгоно.`}
              >
                <select id="pensionBasis" {...form.register("pensionBasis")} className={inputClass}>
                  {PENSION_BASIS.map((b) => (
                    <option key={b} value={b}>{PENSION_BASIS_LABELS[b]}</option>
                  ))}
                </select>
              </FormField>
              {pensionBasis === "5.1.7" && (
                <FormField name="pensionEligibleDate" label="Тэтгэвэр тогтоолгох эрх үүсэх огноо" required>
                  <input id="pensionEligibleDate" type="date" {...form.register("pensionEligibleDate")} className={inputClass} />
                </FormField>
              )}
            </div>
          </div>
        </section>

        {/* ── 3. Хаяг ────────────────────────────────────────── */}
        <section>
          <SectionTitle>Хаяг</SectionTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="birthProvince" label="Төрсөн аймаг/хот">
                <LocationCombobox
                  id="birthProvince"
                  value={form.watch("birthProvince") ?? ""}
                  onChange={handleProvinceChange}
                  options={aimags}
                  placeholder="Аймаг/хот хайх..."
                />
              </FormField>
              <FormField name="birthSum" label="Төрсөн сум/дүүрэг">
                <LocationCombobox
                  id="birthSum"
                  value={form.watch("birthSum") ?? ""}
                  onChange={handleSumChange}
                  options={sumOptions}
                  placeholder={sumOptions.length ? "Сум/дүүрэг хайх..." : "Эхлээд аймаг сонгоно уу"}
                />
              </FormField>
            </div>
            <FormField name="permanentAddress" label="Байнгын оршин суух хаяг">
              <textarea
                id="permanentAddress"
                {...form.register("permanentAddress")}
                rows={2}
                placeholder="Аймаг, сум, гудамж, байр, тоот..."
                className={`${inputClass} resize-none`}
              />
            </FormField>

            {/* Map coordinate picker */}
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">
                Байршлын координат
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">(заавал биш)</span>
              </p>
              <MapLocationPicker
                lat={form.watch("permanentLat") ?? ""}
                lng={form.watch("permanentLng") ?? ""}
                onLatChange={(v) => form.setValue("permanentLat", v, { shouldDirty: true })}
                onLngChange={(v) => form.setValue("permanentLng", v, { shouldDirty: true })}
              />
            </div>
            <FormField name="temporaryAddress" label="Одоогийн оршин суух хаяг">
              <textarea
                id="temporaryAddress"
                {...form.register("temporaryAddress")}
                rows={2}
                placeholder="Аймаг, сум, гудамж, байр, тоот..."
                className={`${inputClass} resize-none`}
              />
            </FormField>
          </div>
        </section>

        {/* ── 4. Яаралтай холбоо барих ───────────────────────── */}
        <section>
          <SectionTitle>Яаралтай холбоо барих</SectionTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField name="emergencyContactName" label="Холбоо барих хүний нэр">
                <input id="emergencyContactName" {...form.register("emergencyContactName")} className={inputClass} />
              </FormField>
              <FormField name="emergencyContactRelation" label="Хамаарал">
                <input id="emergencyContactRelation" {...form.register("emergencyContactRelation")} placeholder="Эхнэр, нөхөр, эцэг..." className={inputClass} />
              </FormField>
            </div>
            <FormField name="emergencyContactPhone" label="Яаралтай холбооны утас">
              <input id="emergencyContactPhone" {...form.register("emergencyContactPhone")} placeholder="99001234" className={inputClass} />
            </FormField>
          </div>
        </section>

        {/* ── 5. Нэмэлт утас ─────────────────────────────────── */}
        <section>
          <SectionTitle>Нэмэлт мэдээлэл</SectionTitle>
          <div className="space-y-4">
            <FormField name="phone2" label="Нэмэлт утасны дугаар">
              <input id="phone2" {...form.register("phone2")} placeholder="88001234" className={inputClass} />
            </FormField>
          </div>
        </section>

        {serverError && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/hr")}
          submitLabel={isEdit ? "Хадгалах" : "Бүртгэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
