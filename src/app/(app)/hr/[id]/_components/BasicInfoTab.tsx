"use client";

import { formatDate } from "@/lib/utils";
import { GENDER_LABEL, MARITAL_LABEL } from "../../_components/EmployeesTable";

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
  citizenship?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  ethnicity?: string | null;
  maritalStatus?: string | null;
  socialInsuranceNo?: string | null;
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
}

export function BasicInfoTab({ employee }: Props) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {/* Хувийн мэдээлэл */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
          Хувийн мэдээлэл
        </h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Field label="Ургийн овог"        value={employee.clanName} />
          <Field label="Иргэншил"           value={employee.citizenship} />
          <Field label="Хүйс"               value={employee.gender ? GENDER_LABEL[employee.gender] : null} />
          <Field label="Төрсөн огноо"       value={formatDate(employee.birthDate)} />
          <Field label="Үндэс угсаа"        value={employee.ethnicity} />
          <Field label="Гэрлэлтийн байдал"  value={employee.maritalStatus ? MARITAL_LABEL[employee.maritalStatus] : null} />
          <Field label="НДД дугаар"         value={employee.socialInsuranceNo} />
        </div>
      </div>

      {/* Холбоо барих */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
          Холбоо барих
        </h2>
        <div className="space-y-3">
          <Field label="И-мэйл"       value={employee.email} />
          <Field label="Үндсэн утас"  value={employee.phone} />
          <Field label="Нэмэлт утас"  value={employee.phone2} />
        </div>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60 pt-2">
          Яаралтай холбоо
        </h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Field label="Нэр"      value={employee.emergencyContactName} />
          <Field label="Хамаарал" value={employee.emergencyContactRelation} />
          <Field label="Утас"     value={employee.emergencyContactPhone} />
        </div>
      </div>

      {/* Хаяг */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4 md:col-span-2">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
          Хаяг
        </h2>
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <Field label="Төрсөн аймаг/хот"         value={employee.birthProvince} />
          <Field label="Төрсөн сум/дүүрэг"         value={employee.birthSum} />
          <Field label="Байнгын оршин суух хаяг"   value={employee.permanentAddress} />
          <Field label="Одоогийн оршин суух хаяг"  value={employee.temporaryAddress} />
        </div>
      </div>
    </div>
  );
}
