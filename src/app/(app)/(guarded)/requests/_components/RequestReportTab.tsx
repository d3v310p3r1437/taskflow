import { redirect } from "next/navigation";
import { getRequestReport } from "@/server/actions/service-requests";
import { RequestReportClient } from "./RequestReportClient";

const SCOPE_NOTE: Record<"org" | "unit" | "self", string> = {
  org:  "Байгууллагын нэгдсэн статистик ба ажилтнаар гүйцэтгэл",
  unit: "Нэгжийн хүрээний статистик ба ажилтнаар гүйцэтгэл",
  self: "Таньд ирсэн хүсэлтийн нэгдсэн байдал",
};

/** PC-26: «Тайлан» tab on /requests (old /requests/report → ?tab=report). Scope: org / unit / self. */
export async function RequestReportTab() {
  const result = await getRequestReport();
  if (!result.ok) redirect("/forbidden");
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{SCOPE_NOTE[result.data.scope]}</p>
      <RequestReportClient initial={result.data} />
    </div>
  );
}
