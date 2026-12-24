"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/server/actions/types";

/** One small form of the report page: run the action, show its errors, refresh. */
export function useSave() {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const save = (call: () => Promise<ActionResult>, done: string, after?: () => void) => start(async () => {
    const res = await call();
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); router.refresh(); return; }
    setErrors({});
    after?.();
    toast.success(done);
    router.refresh();
  });
  return { errors, setErrors, pending, save };
}
