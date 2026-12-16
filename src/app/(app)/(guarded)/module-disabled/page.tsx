import Link from "next/link";
import { PackageX } from "lucide-react";

/** RM-23: a route of a module switched off for the user's organization lands here ((guarded)/layout). */
export default function ModuleDisabledPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
        <PackageX className="h-8 w-8 text-muted-foreground" />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Энэ модуль идэвхгүй байна
        </h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Энэ хэсэг таны байгууллагад одоогоор ашиглагдахгүй байна. Байгууллагын админтай
          холбогдоно уу.
        </p>
      </div>

      <Link
        href="/dashboard"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Хяналтын самбар руу
      </Link>
    </div>
  );
}
