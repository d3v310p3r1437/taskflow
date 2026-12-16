import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import { registerUpload } from "@/lib/storage/registry";

/**
 * Stores an image inserted into a rich-text body (vision / safety briefing). NOT a server action:
 * the calling action checks its module + permission first (RM-23: vision → org-values,
 * safety briefing → briefings). Files keep the historical `briefings/{orgId}` folder.
 */
export async function storeRichTextImage(
  formData: FormData,
  ctx: { userId: string; orgId: string },
): Promise<{ ok: true; data: { url: string } } | { ok: false; error: string }> {
  const file = formData.get("file") as File | null;
  const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
  if (!check.ok) return { ok: false, error: check.error };
  const { url } = await privateStorage.uploadFile(file!, `briefings/${ctx.orgId}`, { ext: check.file.ext });
  await registerUpload({ url, uploaderId: ctx.userId, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });
  return { ok: true, data: { url } };
}
