/**
 * Installing the web app on a phone. Browser only; the event listener is attached in
 * `instrumentation-client.ts`, because Chrome fires `beforeinstallprompt` once, before React is up.
 */
type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** ready: one tap installs it; android / ios: by hand, with instructions; none: already installed, a computer or no HTTPS. */
export type InstallState = "ready" | "android" | "ios" | "none";

export function installStateOf(e: { userAgent: string; touchPoints: number; standalone: boolean; secure: boolean; canPrompt: boolean }): InstallState {
  if (e.standalone || !e.secure) return "none";
  // iPadOS calls itself a Mac
  if (/iPhone|iPad|iPod/.test(e.userAgent) || (/Macintosh/.test(e.userAgent) && e.touchPoints > 1)) return "ios";
  if (!/Android/.test(e.userAgent)) return "none";
  return e.canPrompt ? "ready" : "android";
}

let event: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    if (!/Android/.test(navigator.userAgent)) return; // computers keep the browser's own button
    e.preventDefault();
    event = e as InstallEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => { event = null; tell(); });
}

export const subscribeInstall = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Opened from the icon on the phone's screen, not in a browser tab. */
export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const readInstallState = (): InstallState => installStateOf({
  userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints, secure: window.isSecureContext, canPrompt: event !== null,
  standalone: isStandalone(),
});

/** The browser lets one event be used once. */
export async function promptInstall(): Promise<boolean> {
  const e = event;
  if (!e) return false;
  event = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  tell();
  return outcome === "accepted";
}
