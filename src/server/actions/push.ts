"use server";

import { and, eq } from "drizzle-orm";
import { dbSystem } from "@/db";
import { withOrg } from "@/db/with-org";
import { pushPreferences, pushSubscriptions } from "@/db/schema";
import { DEFAULT_PUSH_PREFERENCES, type PushCategory, type PushPreferences } from "@/lib/push/rules";
import { pushConfig, sendPush } from "@/lib/push/send";
import { allowWhileGated, getSessionOrgId, requireSession } from "@/lib/rbac";
import { pushPreferencesSchema, pushSubscriptionSchema } from "@/lib/validators/push";
import { actionErrorMessage, logActionError, type ActionResult } from "./types";

// Everybody manages only their own browsers and preferences: no permission key, core (never switched off).
const OFF = "Утасны мэдэгдэл энэ системд идэвхгүй байна.";

export async function getMyPushPreferences(): Promise<PushPreferences> {
  allowWhileGated("self");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const [row] = await withOrg(orgId, (tx) => tx.select({ muted: pushPreferences.muted, quietFrom: pushPreferences.quietFrom, quietTo: pushPreferences.quietTo })
    .from(pushPreferences).where(eq(pushPreferences.userId, session.user.id)).limit(1));
  return row ? { ...row, muted: row.muted as PushCategory[] } : DEFAULT_PUSH_PREFERENCES;
}

export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  allowWhileGated("self");
  try {
    const parsed = pushSubscriptionSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    if (!pushConfig()) return { ok: false, error: OFF };
    const { endpoint, keys } = parsed.data;
    // dbSystem: the same browser may have been registered by a person of another organization (shared computer);
    // RLS hides that row, and from now on it must get only this person's messages.
    await dbSystem.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    await withOrg(orgId, (tx) => tx.insert(pushSubscriptions)
      .values({ organizationId: orgId, userId: session.user.id, sessionId: session.session.id, endpoint, p256dh: keys.p256dh, auth: keys.auth })
      .onConflictDoNothing()); // two tabs at once
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("push#save", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  allowWhileGated("self");
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    await withOrg(orgId, (tx) => tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, String(endpoint)), eq(pushSubscriptions.userId, session.user.id))));
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("push#remove", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function savePushPreferences(input: unknown): Promise<ActionResult> {
  allowWhileGated("self");
  try {
    const parsed = pushPreferencesSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const values = { muted: [...new Set(parsed.data.muted)], quietFrom: parsed.data.quiet?.from ?? null, quietTo: parsed.data.quiet?.to ?? null, updatedAt: new Date() };
    await withOrg(orgId, (tx) => tx.insert(pushPreferences).values({ userId: session.user.id, organizationId: orgId, ...values })
      .onConflictDoUpdate({ target: pushPreferences.userId, set: values }));
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("push#preferences", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

const lastTest = new Map<string, number>();
/** «Туршиж үзэх»: to all of the person's own browsers, also in quiet time. */
export async function sendTestPush(): Promise<ActionResult> {
  allowWhileGated("self");
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    if (!pushConfig()) return { ok: false, error: OFF };
    if (Date.now() - (lastTest.get(session.user.id) ?? 0) < 10_000) return { ok: false, error: "Түр хүлээгээд дахин туршина уу." };
    lastTest.set(session.user.id, Date.now());
    const sent = await sendPush({ organizationId: orgId, userIds: [session.user.id], type: "push_test", title: "Туршилтын мэдэгдэл: амжилттай", link: "/notifications" }, { ignoreQuiet: true });
    return sent > 0 ? { ok: true, data: undefined } : { ok: false, error: "Илгээж чадсангүй. «Бусад» төрөл унтраалттай эсэхийг шалгаад, мэдэгдлээ унтрааж дахин асаана уу." };
  } catch (err) {
    logActionError("push#test", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
