"use client";

import { useState } from "react";
import { KeyRound, Eye, EyeOff } from "lucide-react";
import { forceChangePassword } from "@/server/actions/change-password";

export default function ChangePasswordPage() {
  const [isPending, setIsPending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFieldErrors({});
    setServerError(null);
    setIsPending(true);
    const fd = new FormData(e.currentTarget);

    try {
      const result = await forceChangePassword(fd);
      if (!result.ok) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        setServerError(result.error);
        setIsPending(false);
        return;
      }
      // Hard redirect so the fresh page load re-reads mustChangePassword=false from DB
      window.location.href = "/dashboard";
    } catch {
      setServerError("Алдаа гарлаа. Дахин оролдоно уу.");
      setIsPending(false);
    }
  }

  return (
    <div className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-card p-8 shadow-sm">
      {/* Header */}
      <div className="space-y-1 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <KeyRound className="h-6 w-6 text-primary" />
        </div>
        <h1 className="text-xl font-semibold text-foreground">Нууц үг солих</h1>
        <p className="text-sm text-muted-foreground">
          Аюулгүй байдлын үүднээс шинэ нууц үг тохируулна уу.
        </p>
      </div>

      {serverError && !Object.keys(fieldErrors).length && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
          {serverError}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* New password */}
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground" htmlFor="newPassword">
            Шинэ нууц үг
          </label>
          <div className="relative">
            <input
              id="newPassword"
              name="newPassword"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              placeholder="Дор хаяж 8 тэмдэгт"
              disabled={isPending}
            />
            <button
              aria-label="Нууц үг харах эсвэл нуух"
              type="button"
              tabIndex={-1}
              onClick={() => setShowNew((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.newPassword && (
            <p className="text-xs text-danger-emphasis">{fieldErrors.newPassword}</p>
          )}
        </div>

        {/* Confirm password */}
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground" htmlFor="confirmPassword">
            Нууц үг давтах
          </label>
          <div className="relative">
            <input
              id="confirmPassword"
              name="confirmPassword"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              placeholder="Нууц үгийг давтан оруулна уу"
              disabled={isPending}
            />
            <button
              aria-label="Нууц үг харах эсвэл нуух"
              type="button"
              tabIndex={-1}
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="text-xs text-danger-emphasis">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? "Хадгалж байна..." : "Нууц үг солих"}
        </button>
      </form>
    </div>
  );
}
