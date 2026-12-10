import { Clock } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";
import type { ExtensionRequest } from "@/server/actions/tasks";

/** «Хугацаа сунгалтын хүсэлт» — the latest extension request and its decision. */
export function ExtensionRequestCard({ extensionRequest }: { extensionRequest: ExtensionRequest }) {
  return (
    <div className={`rounded-xl border p-5 shadow-sm space-y-3 ${
      extensionRequest.status === "pending"
        ? "border-warning/50 bg-warning-subtle/40"
        : extensionRequest.status === "approved"
        ? "border-success/50 bg-success-subtle/40"
        : "border-destructive/30 bg-destructive/5"
    }`}>
      <div className="flex items-center gap-2">
        <Clock className={`h-4 w-4 shrink-0 ${
          extensionRequest.status === "pending"   ? "text-warning" :
          extensionRequest.status === "approved"  ? "text-success"  :
          "text-danger-emphasis"
        }`} />
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Хугацаа сунгалтын хүсэлт
        </span>
        <div className="ml-auto">
          {extensionRequest.status === "pending"  && <StatusBadge variant="warning" label="Хүлээгдэж байна" dot />}
          {extensionRequest.status === "approved" && <StatusBadge variant="success" label="Зөвшөөрөгдсөн" />}
          {extensionRequest.status === "rejected" && <StatusBadge variant="danger"  label="Татгалзагдсан" />}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <span className="text-muted-foreground">Шинэ хугацаа: </span>
          <span className="font-medium">{formatDateTime(extensionRequest.newDueDate)}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Гаргасан: </span>
          <span className="font-medium">{formatDateTime(extensionRequest.createdAt)}</span>
        </div>
      </div>
      <p className="text-sm text-foreground whitespace-pre-wrap">{extensionRequest.reason}</p>
      {extensionRequest.reviewNote && (
        <p className="text-sm text-muted-foreground italic border-t border-border pt-2">
          Шийдвэр: {extensionRequest.reviewNote}
        </p>
      )}
    </div>
  );
}
