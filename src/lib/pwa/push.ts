/** Push messages of THIS browser. Client only. */
import { removePushSubscription, savePushSubscription } from "@/server/actions/push";

/** install: an iPhone can do it only from the installed app; none: no HTTPS or an old browser. */
export type PushSupport = "ready" | "denied" | "install" | "none";
/** Who switched it on in this browser: somebody else signing in here is asked again. */
const OWNER = "push-owner";
const owner = (value?: string | null) => {
  try { if (value === null) localStorage.removeItem(OWNER); else if (value) localStorage.setItem(OWNER, value); return localStorage.getItem(OWNER); } catch { return null; }
};

export function pushSupport(): PushSupport {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) return "none";
  if (!("PushManager" in window) || !("Notification" in window)) return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "install" : "none";
  return Notification.permission === "denied" ? "denied" : "ready";
}
export const isPushOn = (userId: string) => pushSupport() === "ready" && Notification.permission === "granted" && owner() === userId;

const keyBytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscribe(publicKey: string) {
  const reg = await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  const old = await reg.pushManager.getSubscription();
  const oldKey = old?.options.applicationServerKey;
  if (old && oldKey && new Uint8Array(oldKey).every((b, i) => b === key[i])) return old;
  await old?.unsubscribe(); // made with another server key: it would never receive anything
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Must run from a tap: the phone then shows its own permission question. */
export async function enablePush(userId: string, publicKey: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if ((await Notification.requestPermission()) !== "granted") return { ok: false, error: "Зөвшөөрөл өгөөгүй тул мэдэгдэл ирэхгүй." };
    const saved = await savePushSubscription((await subscribe(publicKey)).toJSON());
    if (!saved.ok) return saved;
    owner(userId);
    return { ok: true };
  } catch {
    return { ok: false, error: "Мэдэгдлийг асааж чадсангүй. Интернэт холболтоо шалгаад дахин оролдоно уу." };
  }
}

export async function disablePush(): Promise<void> {
  await syncing; // otherwise a report still on its way would register the browser again
  owner(null);
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!sub) return;
  await removePushSubscription(sub.endpoint).catch(() => null);
  await sub.unsubscribe();
}

/** On every start: a new sign-in session, or a subscription the browser renewed, is reported again. */
let syncing: Promise<unknown> = Promise.resolve();
export function syncPush(userId: string, publicKey: string): void {
  if (!isPushOn(userId)) return;
  syncing = subscribe(publicKey).then((s) => savePushSubscription(s.toJSON())).catch(() => { /* next start */ });
}

/** The number on the app's icon (installed app only). */
export function setIconCount(n: number): void {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  void (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {});
}
