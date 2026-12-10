import { toast } from "sonner";
import type { FieldErrors } from "@/lib/validators/field-errors";

/**
 * RM-18: after a failed `checkFields`, once React has rendered the inline errors, move focus to the
 * first invalid control inside `root` — the submitted form, so a stale error in another form on the
 * page (or behind a dialog's focus trap) is never picked (FieldShell sets aria-invalid). When none of the failing fields is rendered
 * as an input (e.g. a recipients list, a form-level rule), show the first message as a toast instead,
 * so the user always gets feedback.
 */
export function showClientErrors(errors: FieldErrors, root: ParentNode | null): void {
  requestAnimationFrame(() => {
    const el = (root ?? document).querySelector<HTMLElement>('[aria-invalid="true"]');
    if (el) el.focus();
    else toast.error(Object.values(errors)[0] ?? "Мэдээлэл буруу байна.");
  });
}
