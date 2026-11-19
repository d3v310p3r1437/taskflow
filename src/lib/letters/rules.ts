/** Албан захидлын цэвэр дүрмүүд (DB/session-гүй). */

/** Q-29 / Q-34 (LET-002): захидал, хариуны агуулгын дээд урт ба хүлээн авагчийн дээд тоо. */
export const LETTER_BODY_MAX = 20_000;
export const LETTER_MAX_RECIPIENTS = 500;

/** Шийдвэрлэсэн (давхардалгүй) хүлээн авагчийн тоо хязгаараас хэтэрсэн эсэх. */
export function checkRecipientCount(count: number): string | null {
  return count > LETTER_MAX_RECIPIENTS
    ? `Нэг захидлыг хамгийн ихдээ ${LETTER_MAX_RECIPIENTS} хүнд илгээнэ (сонгосон: ${count}). Хүлээн авагчийг багасгана уу.`
    : null;
}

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
  if (trimmedBody.length > LETTER_BODY_MAX) {
    return { ok: false, error: `Хариу хэт урт байна (хамгийн ихдээ ${LETTER_BODY_MAX.toLocaleString("en-US")} тэмдэгт).` };
  }
  return { ok: true, body: trimmedBody };
}
