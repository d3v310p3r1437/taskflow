import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Pencil, ArrowLeft } from "lucide-react";
import { getEmployeeById } from "@/server/actions/employees";
import { guard } from "@/lib/rbac";
import { StatusBadge } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getUserColor } from "@/lib/utils/unit-colors";
import { formatDate } from "@/lib/utils";
import { GENDER_LABEL, MARITAL_LABEL } from "../_components/EmployeesTable";

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-foreground">{value || "—"}</p>
    </div>
  );
}

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const employee = await guard(getEmployeeById(id));
  if (!employee) notFound();

  const initials = `${employee.lastName.charAt(0)}${employee.firstName.charAt(0)}`.toUpperCase();
  const color    = getUserColor(employee.id);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Back + actions */}
      <div className="flex items-center justify-between">
        <Link
          href="/hr"
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Жагсаалт руу буцах
        </Link>
        <PermissionGate permission="hr:write">
          <Link
            href={`/hr/${employee.id}/edit`}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Pencil className="h-3.5 w-3.5" />
            Засах
          </Link>
        </PermissionGate>
      </div>

      {/* Hero card */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-5">
          {employee.avatarUrl ? (
            <div className="relative h-16 w-16 overflow-hidden rounded-full border border-border">
              <Image src={employee.avatarUrl} alt={initials} fill className="object-cover" unoptimized />
            </div>
          ) : (
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full text-lg font-bold"
              style={{ backgroundColor: color.bg, color: color.text, outline: `2px solid ${color.ring}`, outlineOffset: "2px" }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-foreground">{employee.lastName} {employee.firstName}</h1>
            <p className="mt-0.5 font-mono text-sm text-muted-foreground">{employee.registerNo ?? "—"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge
                variant={employee.isActive ? "success" : "neutral"}
                label={employee.isActive ? "Нэвтрэх боломжтой" : "Хандалт хаалттай"}
                dot
              />
              {employee.profileStatus && (
                <StatusBadge
                  variant={employee.profileStatus === "active" ? "success" : "neutral"}
                  label={employee.profileStatus === "active" ? "Идэвхтэй бүртгэл" : "Архив"}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Details grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">

        {/* Хувийн мэдээлэл */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">Хувийн мэдээлэл</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Field label="Ургийн овог"     value={employee.clanName} />
            <Field label="Иргэншил"        value={employee.citizenship} />
            <Field label="Хүйс"            value={employee.gender ? GENDER_LABEL[employee.gender] : null} />
            <Field label="Төрсөн огноо"    value={formatDate(employee.birthDate)} />
            <Field label="Үндэс угсаа"     value={employee.ethnicity} />
            <Field label="Гэрлэлтийн байдал" value={employee.maritalStatus ? MARITAL_LABEL[employee.maritalStatus] : null} />
            <Field label="НДД дугаар"      value={employee.socialInsuranceNo} />
          </div>
        </div>

        {/* Холбоо барих */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">Холбоо барих</h2>
          <div className="space-y-3">
            <Field label="И-мэйл"        value={employee.email} />
            <Field label="Үндсэн утас"   value={employee.phone} />
            <Field label="Нэмэлт утас"   value={employee.phone2} />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60 pt-2">Яаралтай холбоо</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Field label="Нэр"     value={employee.emergencyContactName} />
            <Field label="Хамаарал" value={employee.emergencyContactRelation} />
            <Field label="Утас"    value={employee.emergencyContactPhone} />
          </div>
        </div>

        {/* Хаяг */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4 md:col-span-2">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">Хаяг</h2>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3">
            <Field label="Төрсөн аймаг/хот"          value={employee.birthProvince} />
            <Field label="Төрсөн сум/дүүрэг"          value={employee.birthSum} />
            <Field label="Байнгын оршин суух хаяг"    value={employee.permanentAddress} />
            <Field label="Одоогийн оршин суух хаяг"   value={employee.temporaryAddress} />
          </div>
        </div>
      </div>
    </div>
  );
}
