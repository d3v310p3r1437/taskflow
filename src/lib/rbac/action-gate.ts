// AUTH-009 (4.2a): the on-leave and compliance gates, enforced for server actions — not only by
// the layouts. Server-only helper (NOT a "use server" module).
//
// A server action is POSTed to any route with a global action id, so the URL can't tell which
// action runs. Instead every action is gated by default (requireSession → assertActionAllowed) and
// the few that a gated user still needs mark themselves first: allowWhileGated("self" | "quiz").
//
// Only the action itself is gated: after an action Next re-renders the page in the SAME request
// ("render" phase) and those layouts/pages must keep working. Next 16 exposes that phase only on
// its internal request store; if it can't be read we fail open (log) rather than break pages —
// the e2e flow (tests/e2e/guard/flows/action-gate.spec.ts) catches a Next upgrade changing it.
import { headers } from "next/headers";

export type GateKind = "leave" | "compliance";
export type GateScope = "self" | "quiz";

/**
 * Pure rule. On leave (non-management): only "self" actions (own profile, notifications, password,
 * chat, briefing). Compliance-locked: "self" + "quiz" (take / practice / join live) — the same
 * places the layouts let them reach.
 */
export function isAllowedWhileGated(kind: GateKind, scopes: ReadonlySet<GateScope>): boolean {
  if (scopes.has("self")) return true;
  return kind === "compliance" && scopes.has("quiz");
}

export const GATE_MESSAGES: Record<GateKind, string> = {
  leave: "Чөлөөтэй байх хугацаанд энэ үйлдлийг хийх боломжгүй.",
  compliance: "Заавал өгөх тестээ эхлээд өгнө үү. Тэнцсэний дараа бусад үйлдэл нээгдэнэ.",
};

type Store = { type?: string; phase?: string };
let warned = false;

function requestStore(): Store | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("next/dist/server/app-render/work-unit-async-storage.external") as {
      workUnitAsyncStorage?: { getStore(): Store | undefined };
    };
    const store = mod.workUnitAsyncStorage?.getStore();
    return store && store.type === "request" ? store : null;
  } catch (err) {
    if (!warned) {
      warned = true;
      console.error("[action-gate] request store unavailable — gate left open:", err);
    }
    return null;
  }
}

/** Per-request scopes marked by allowWhileGated (keyed by Next's request store object). */
const allowed = new WeakMap<object, Set<GateScope>>();

/**
 * Marks the running server action as usable while gated. Call it FIRST in the action body, before
 * any requireSession / getSessionOrgId / requirePermission.
 */
export function allowWhileGated(...scopes: GateScope[]): void {
  const store = requestStore();
  if (!store) return;
  const set = allowed.get(store) ?? new Set<GateScope>();
  for (const s of scopes) set.add(s);
  allowed.set(store, set);
}

/** The scopes the current action marked, or null when this is not a server-action call. */
export async function currentActionScopes(): Promise<ReadonlySet<GateScope> | null> {
  const store = requestStore();
  if (!store || store.phase !== "action") return null;
  if (!(await headers()).has("next-action")) return null; // route handlers also run in "action" phase
  return allowed.get(store) ?? new Set();
}

/** Memo of the gate decision per request (the inputs don't change within one action). */
const decided = new WeakMap<object, Promise<GateKind | null>>();

export function memoGateKind(compute: () => Promise<GateKind | null>): Promise<GateKind | null> {
  const store = requestStore();
  if (!store) return compute();
  let p = decided.get(store);
  if (!p) {
    p = compute();
    decided.set(store, p);
  }
  return p;
}
