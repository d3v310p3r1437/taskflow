/**
 * Usage:
 *   const form = useForm<Schema>({ resolver: zodResolver(schema) });
 *   <FormProvider {...form}>
 *     <form onSubmit={form.handleSubmit(onSubmit)}>
 *       <FormField name="email" label="Имэйл хаяг" required>
 *         <input type="email" {...form.register("email")} />
 *       </FormField>
 *       <FormActions onCancel={() => router.back()} isLoading={isPending} />
 *     </form>
 *   </FormProvider>
 */
"use client";

import { Children, cloneElement, isValidElement, type ReactElement } from "react";
import { useFormContext } from "react-hook-form";
import { cn } from "@/lib/utils";

interface FieldShellProps {
  /** id given to the single child control (and the label's htmlFor) */
  id: string;
  label: React.ReactNode;
  required?: boolean;
  hint?: string;
  /** Inline error under the control (client Zod or server `fieldErrors`) */
  error?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Label + control + inline error without react-hook-form (9.5). Use it in plain useState forms:
 *   <FieldShell id="title" label="Гарчиг" required error={errors.title}>
 *     <input value={title} onChange={…} className={inputClass} />
 *   </FieldShell>
 * A single element child gets id / aria-invalid / aria-describedby (9.2 axe «label»).
 */
export function FieldShell({ id, label, required, hint, error, className, children }: FieldShellProps) {
  const errorId = `${id}-error`;
  const only = Children.count(children) === 1 && isValidElement(children) ? (children as ReactElement<Record<string, unknown>>) : null;
  const controlId = (only?.props.id as string | undefined) ?? id;
  const control = only
    ? cloneElement(only, {
        id: controlId,
        "aria-invalid": error ? true : (only.props["aria-invalid"] as boolean | undefined),
        "aria-describedby": error ? errorId : (only.props["aria-describedby"] as string | undefined),
      })
    : children;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={controlId} className="text-sm font-medium text-foreground">
        {label}
        {required && <span className="ml-1 text-danger-emphasis">*</span>}
      </label>
      <div
        className={cn(
          error &&
            "[&_input]:border-destructive [&_input]:bg-destructive/5 [&_select]:border-destructive [&_select]:bg-destructive/5 [&_textarea]:border-destructive [&_textarea]:bg-destructive/5"
        )}
      >
        {control}
      </div>
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <FormError message={error} id={errorId} />}
    </div>
  );
}

interface FormFieldProps {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

/** react-hook-form flavour: reads `errors[name]` from the surrounding FormProvider. */
export function FormField({ name, ...rest }: FormFieldProps) {
  const { formState: { errors } } = useFormContext();
  const error = errors[name]?.message as string | undefined;
  return <FieldShell id={name} error={error} {...rest} />;
}

export function FormError({ message, id }: { message: string; id?: string }) {
  return <p id={id} role="alert" className="text-xs text-danger-emphasis">{message}</p>;
}

export function FormLabel({
  htmlFor,
  required,
  children,
}: {
  htmlFor: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
      {children}
      {required && <span className="ml-1 text-danger-emphasis">*</span>}
    </label>
  );
}

/** Shared input class — apply to any <input>, <select>, <textarea> inside a FormField. */
export const inputClass = cn(
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground",
  "placeholder:text-muted-foreground outline-none",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-shadow",
  "disabled:cursor-not-allowed disabled:opacity-50"
);
