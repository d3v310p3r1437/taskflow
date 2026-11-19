// AUTH-009 (4.2a): the on-leave and compliance gates, enforced for server actions — not only by
// the layouts. Server-only helper (NOT a "use server" module).
//
// A server action is POSTed to any route with a global action id, so the URL can't tell which
// action runs. Instead every action is gated by default (requireSession → assertActionAllowed) and
// the few that a gated user still needs mark themselves first: allowWhileGated("self" | "quiz").
//
// Only the action itself is gated: after an action Next re-renders the page in the SAME request
// and those layouts/pages must keep working. "Inside an action" = Next's action store says
// isAction (and not a route handler) AND the request store is in the "action" phase. This covers
// both fetch actions (Next-Action header) and no-JS form posts (multipart, decoded by
// decodeAction — no header!). The fetch re-render runs under actionAsyncStorage.exit and the form
// re-render after handleAction returns, so neither is gated. Both stores are Next internals: if
// they can't be read we fail open and log rather than break pages — the e2e flow
// (tests/e2e/guard/flows/action-gate.spec.ts) catches a Next upgrade changing them.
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
type ActionStore = { isAction?: boolean; isAppRoute?: boolean };
let warned = false;

function warnOnce(msg: string, err?: unknown) {
  if (warned) return;
  warned = true;
  console.error(`[action-gate] ${msg} — gate left open`, err ?? "");
}

function requestStore(): Store | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("next/dist/server/app-render/work-unit-async-storage.external") as {
      workUnitAsyncStorage?: { getStore(): Store | undefined };
    };
    const store = mod.workUnitAsyncStorage?.getStore();
    return store && store.type === "request" ? store : null;
  } catch (err) {
    warnOnce("request store unavailable", err);
    return null;
  }
}

function actionStore(): ActionStore | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("next/dist/server/app-render/action-async-storage.external") as {
      actionAsyncStorage?: { getStore(): ActionStore | undefined };
    };
    return mod.actionAsyncStorage?.getStore() ?? null;
  } catch (err) {
    warnOnce("action store unavailable", err);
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
  const action = actionStore();
  if (!store) {
    // Not in a request — unless the internals moved: a fetch action still carries its header.
    if ((await headers()).has("next-action")) warnOnce("Next request store not readable inside an action");
    return null;
  }
  if (!action) return null; // render (incl. the post-action re-render under actionAsyncStorage.exit)
  // route handlers run with isAppRoute (and phase "action"); renders are outside the action store
  if (!action.isAction || action.isAppRoute || store.phase !== "action") return null;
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
