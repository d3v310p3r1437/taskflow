import { PageHeader } from "@/components/shared";
import { AttendanceImportClient } from "./_components/AttendanceImportClient";

/** MP-01: цаг бүртгэх төхөөрөмжийн файл (.csv / .xlsx) импорт (attendance:manage — layout.tsx guard). */
export default function AttendanceImportPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Ирцийн файл импорт" description="Цаг бүртгэх төхөөрөмжөөс гаргасан CSV / Excel файлыг оруулна. Файлын цаг нь Улаанбаатарын цаг гэж тооцогдоно." />
      <AttendanceImportClient />
    </div>
  );
}
