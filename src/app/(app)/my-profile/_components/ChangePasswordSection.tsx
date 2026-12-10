"use client";

import { useState, useTransition } from "react";
import { KeyRound, Eye, EyeOff, Check } from "lucide-react";
import { changeMyPassword } from "@/server/actions/change-password";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { selfPasswordSchema } from "@/lib/validators/change-password";

const inputClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50";

type Field = "currentPassword" | "newPassword" | "confirmPassword";

export function ChangePasswordSection() {
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState<Record<Field, boolean>>({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function toggle(f: Field) {
    setShow((s) => ({ ...s, [f]: !s[f] }));
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFieldErrors({});
    setServerError(null);
    setSuccess(false);
    const form = e.currentTarget;
    const fd = new FormData(form);

    // RM-18: same schema as the server action — inline errors without a round trip.
    const clientErrors = checkFields(selfPasswordSchema, {
      currentPassword: fd.get("currentPassword") ?? "",
      newPassword: fd.get("newPassword") ?? "",
      confirmPassword: fd.get("confirmPassword") ?? "",
    });
    if (clientErrors) { setFieldErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await changeMyPassword(fd);
      if (!result.ok) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        setServerError(result.error);
        return;
      }
      form.reset();
      setSuccess(true);
      setOpen(false);
    });
  }

  const fields: { name: Field; label: string; autoComplete: string; placeholder: string }[] = [
    { name: "currentPassword", label: "Одоогийн нууц үг", autoComplete: "current-password", placeholder: "Одоогийн нууц үг" },
    { name: "newPassword", label: "Шинэ нууц үг", autoComplete: "new-password", placeholder: "Хамгийн багадаа 8 тэмдэгт" },
    { name: "confirmPassword", label: "Шинэ нууц үг давтах", autoComplete: "new-password", placeholder: "Шинэ нууц үгийг давтах" },
  ];

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <KeyRound className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Нууц үг</h2>
            <p className="text-xs text-muted-foreground">Аюулгүй байдлын үүднээс нууц үгээ тогтмол шинэчилж байгаарай.</p>
          </div>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setSuccess(false);
            }}
            className="shrink-0 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            Нууц үг солих
          </button>
        )}
      </div>

      {success && !open && (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-success/30 bg-success-subtle px-3 py-2 text-sm text-success-emphasis">
          <Check className="h-4 w-4" />
          Нууц үг амжилттай солигдлоо.
        </p>
      )}

      {open && (
        <form onSubmit={handleSubmit} noValidate className="mt-4 max-w-sm space-y-4">
          {serverError && !Object.keys(fieldErrors).length && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">{serverError}</p>
          )}

          {fields.map((f) => (
            <div key={f.name} className="space-y-1">
              <label className="text-sm font-medium text-foreground" htmlFor={f.name}>
                {f.label}
              </label>
              <div className="relative">
                <input
                  id={f.name}
                  name={f.name}
                  type={show[f.name] ? "text" : "password"}
                  autoComplete={f.autoComplete}
                  required
                  disabled={isPending}
                  placeholder={f.placeholder}
                  aria-invalid={fieldErrors[f.name] ? true : undefined}
                  aria-describedby={fieldErrors[f.name] ? `${f.name}-error` : undefined}
                  className={inputClass}
                />
                <button
                  aria-label="Нууц үг харах эсвэл нуух"
                  type="button"
                  tabIndex={-1}
                  onClick={() => toggle(f.name)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {show[f.name] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors[f.name] && <p id={`${f.name}-error`} role="alert" className="text-xs text-danger-emphasis">{fieldErrors[f.name]}</p>}
            </div>
          ))}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? "Хадгалж байна..." : "Хадгалах"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setOpen(false);
                setFieldErrors({});
                setServerError(null);
              }}
              className="rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              Цуцлах
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
