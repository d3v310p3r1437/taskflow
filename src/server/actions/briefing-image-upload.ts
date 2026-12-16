"use server";

import { requireSession, getMyPermissions, getSessionOrgId } from "@/lib/rbac";
import { storeRichTextImage } from "@/lib/rich-text-image";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

export async function uploadBriefingImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireModule("briefings");
    const session = await requireSession();
    const perms = await getMyPermissions();
    const allowed =
      perms.includes("*") ||
      perms.includes("safety:manage"); // RM-23: vision images → uploadVisionImage (org-values)
    if (!allowed) return { ok: false, error: "Зураг хуулах эрх байхгүй." };
    const orgId = await getSessionOrgId();
    return await storeRichTextImage(formData, { userId: session.user.id, orgId });
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
