"use client";

import { useState, useTransition } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Loader2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/utils";
import { GENDER_LABEL, MARITAL_LABEL } from "../../_components/EmployeesTable";
import { PENSION_BASIS_LABELS, normalizePensionBasis } from "@/lib/hr/pension-basis";
import { FormField, inputClass } from "@/components/shared";
import { contactAddressSchema, type ContactAddressPayload } from "@/lib/validators/employee-change-requests";
import { requestProfileChange } from "@/server/actions/employee-change-requests";

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-foreground">{value || "—"}</p>
    </div>
  );
}

type EmployeeData = {
  clanName?: string | null;
  isForeign?: boolean | null;
  foreignDocumentNumber?: string | null;
  citizenship?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  ethnicity?: string | null;
  maritalStatus?: string | null;
  socialInsuranceNo?: string | null;
  pensionBasis?: string | null;
  pensionEligibleDate?: string | null;
  email: string;
  phone?: string | null;
  phone2?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  birthProvince?: string | null;
  birthSum?: string | null;
  permanentAddress?: string | null;
  temporaryAddress?: string | null;
};

interface Props {
  employee: EmployeeData;
  isOwnProfile?: boolean;
  pendingCount?: number;
}

export function BasicInfoTab({ employee, isOwnProfile, pendingCount = 0 }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<ContactAddressPayload>({
    resolver: zodResolver(contactAddressSchema),
    defaultValues: {
      phone2:                   employee.phone2                   ?? "",
      emergencyContactName:     employee.emergencyContactName     ?? "",
      emergencyContactRelation: employee.emergencyContactRelation ?? "",
      emergencyContactPhone:    employee.emergencyContactPhone    ?? "",
      permanentAddress:         employee.permanentAddress         ?? "",
      temporaryAddress:         employee.temporaryAddress         ?? "",
    },
  });

  const onSubmit = (data: ContactAddressPayload) => {
    startTransition(async () => {
      const result = await requestProfileChange(data);
      if (result.ok) {
        toast.success("Өөрчлөлтийн хүсэлт амжилттай илгээгдлээ. HR батлахыг хүлээнэ үү.");
        setIsEditing(false);
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {/* Хувийн мэдээлэл — always read-only */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Хувийн мэдээлэл
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
          <Field label="Ургийн овог"        value={employee.clanName} />
          <Field label="Иргэншил"           value={employee.citizenship} />
          {employee.isForeign && (
            <Field label="Гадаад иргэний баримт" value={employee.foreignDocumentNumber} />
          )}
          <Field label="Хүйс"               value={employee.gender ? GENDER_LABEL[employee.gender] : null} />
          <Field label="Төрсөн огноо"       value={formatDate(employee.birthDate)} />
          <Field label="Үндэс угсаа"        value={employee.ethnicity} />
          <Field label="Гэрлэлтийн байдал"  value={employee.maritalStatus ? MARITAL_LABEL[employee.maritalStatus] : null} />
          <Field label="НДД дугаар"         value={employee.socialInsuranceNo} />
          <Field
            label="Тэтгэврийн үндэслэл"
            value={PENSION_BASIS_LABELS[normalizePensionBasis(employee.pensionBasis)]
              + (employee.pensionBasis === "5.1.7" && employee.pensionEligibleDate ? ` · ${formatDate(employee.pensionEligibleDate)}` : "")}
          />
        </div>
      </div>

      {isEditing ? (
        /* ── Edit form: spans both Холбоо барих + Хаяг ── */
        <FormProvider {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="md:col-span-1 rounded-xl border border-primary/40 bg-card p-5 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-primary">
                Холбоо / Хаяг засах
              </h2>
              <button
                type="button"
                onClick={() => { setIsEditing(false); form.reset(); }}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Болих
              </button>
            </div>

            {/* Email + primary phone: read-only info */}
            <div className="space-y-1 rounded-lg bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
              <p><span className="font-medium text-foreground">И-мэйл:</span> {employee.email}</p>
              <p><span className="font-medium text-foreground">Үндсэн утас:</span> {employee.phone || "—"}</p>
              <p className="text-xs pt-0.5">↑ Эдгээрийг HR-ээр л өөрчилнө.</p>
            </div>

            <FormField name="phone2" label="Нэмэлт утас">
              <input
                id="phone2"
                type="text"
                className={inputClass}
                placeholder="+976 ..."
                {...form.register("phone2")}
              />
            </FormField>

            <div className="border-t border-border pt-4 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Яаралтай холбоо
              </p>
              <FormField name="emergencyContactName" label="Нэр">
                <input
                  id="emergencyContactName"
                  type="text"
                  className={inputClass}
                  {...form.register("emergencyContactName")}
                />
              </FormField>
              <FormField name="emergencyContactRelation" label="Хамаарал">
                <input
                  id="emergencyContactRelation"
                  type="text"
                  className={inputClass}
                  placeholder="Эхнэр, эцэг, ..."
                  {...form.register("emergencyContactRelation")}
                />
              </FormField>
              <FormField name="emergencyContactPhone" label="Утас">
                <input
                  id="emergencyContactPhone"
                  type="text"
                  className={inputClass}
                  {...form.register("emergencyContactPhone")}
                />
              </FormField>
            </div>

            <div className="border-t border-border pt-4 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Хаяг
              </p>
              <FormField name="permanentAddress" label="Байнгын оршин суух хаяг">
                <textarea
                  id="permanentAddress"
                  rows={2}
                  className={inputClass}
                  {...form.register("permanentAddress")}
                />
              </FormField>
              <FormField name="temporaryAddress" label="Одоогийн оршин суух хаяг">
                <textarea
                  id="temporaryAddress"
                  rows={2}
                  className={inputClass}
                  {...form.register("temporaryAddress")}
                />
              </FormField>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isPending}
                className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Хүсэлт илгээх
              </button>
            </div>
          </form>
        </FormProvider>
      ) : (
        /* ── Read-only: Холбоо барих ── */
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Холбоо барих
            </h2>
            {isOwnProfile && (
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <Pencil className="h-3 w-3" />
                Засах
              </button>
            )}
          </div>

          {isOwnProfile && pendingCount > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-subtle px-3 py-2 text-xs text-warning-emphasis">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Хүлээгдэж буй {pendingCount} өөрчлөлтийн хүсэлт байна — HR батлах хүртэл хуучин утга харагдана.
            </div>
          )}

          <div className="space-y-3">
            <Field label="И-мэйл"       value={employee.email} />
            <Field label="Үндсэн утас"  value={employee.phone} />
            <Field label="Нэмэлт утас"  value={employee.phone2} />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground pt-2">
            Яаралтай холбоо
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            <Field label="Нэр"      value={employee.emergencyContactName} />
            <Field label="Хамаарал" value={employee.emergencyContactRelation} />
            <Field label="Утас"     value={employee.emergencyContactPhone} />
          </div>
        </div>
      )}

      {/* Хаяг — read-only (edit is inline above when isEditing) */}
      {!isEditing && (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4 md:col-span-2">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Хаяг
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
            <Field label="Төрсөн аймаг/хот"         value={employee.birthProvince} />
            <Field label="Төрсөн сум/дүүрэг"         value={employee.birthSum} />
            <Field label="Байнгын оршин суух хаяг"   value={employee.permanentAddress} />
            <Field label="Одоогийн оршин суух хаяг"  value={employee.temporaryAddress} />
          </div>
        </div>
      )}
    </div>
  );
}
