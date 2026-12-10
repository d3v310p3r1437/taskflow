import Link from "next/link";
import { ShieldX } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
        <ShieldX className="h-8 w-8 text-danger-emphasis" />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Хандах эрхгүй
        </h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Энэ хуудсыг харах эрх байхгүй байна. Хэрэв буруу гэж бодвол системийн
          администратортай холбоо барина уу.
        </p>
      </div>

      <Link
        href="/dashboard"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Нүүр хуудас руу буцах
      </Link>
    </div>
  );
}
