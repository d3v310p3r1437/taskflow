/** Албан захидлын цэвэр дүрмүүд (DB/session-гүй). */

/** Хүлээн авагчдыг userId-аар давхардуулахгүй (эхний тохиолдол хожно, дараалал хадгална). */
export function dedupeRecipients<T extends { userId: string }>(recipients: T[]): T[] {
  const seen = new Set<string>();
  return recipients.filter(({ userId }) => {
    if (seen.has(userId)) return false;
    seen.add(userId);
    return true;
  });
}

/** Хариуны агуулгыг trim хийж шалгана. */
export function normalizeReplyBody(
  body: string,
): { ok: true; body: string } | { ok: false; error: string } {
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    return { ok: false, error: "Хариуны агуулга хоосон байна." };
  }
  if (trimmedBody.length > 50000) {
    return { ok: false, error: "Хариу хэт урт байна." };
  }
  return { ok: true, body: trimmedBody };
}
