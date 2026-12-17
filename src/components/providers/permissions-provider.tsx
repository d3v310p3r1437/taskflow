"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { MODULE_KEYS, isPathEnabled, type ModuleKey } from "@/lib/modules/registry";

const PermissionsContext = createContext<string[]>([]);
/** RM-23: modules enabled for the user's organization (default: all — no org / no session). */
const ModulesContext = createContext<ReadonlySet<ModuleKey>>(new Set(MODULE_KEYS));

export function PermissionsProvider({
  permissions,
  modules,
  children,
}: {
  permissions: string[];
  /** Enabled module keys of the user's organization (RM-23). */
  modules: ModuleKey[];
  children: React.ReactNode;
}) {
  const moduleSet = useMemo<ReadonlySet<ModuleKey>>(() => new Set(modules), [modules]);
  return (
    <PermissionsContext.Provider value={permissions}>
      <ModulesContext.Provider value={moduleSet}>{children}</ModulesContext.Provider>
    </PermissionsContext.Provider>
  );
}

/** Returns the raw permission key array (includes "*" for super-admin). */
export function usePermissions(): string[] {
  return useContext(PermissionsContext);
}

/** Returns true if the current user has the given permission key. */
export function useHasPermission(key: string): boolean {
  const perms = useContext(PermissionsContext);
  return perms.includes("*") || perms.includes(key);
}

/**
 * Renders children only when the current user has the given permission.
 * Uses the same context so no extra fetch is needed.
 */
export function PermissionGate({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const perms = useContext(PermissionsContext);
  const has = perms.includes("*") || perms.includes(permission);
  if (!has) return null;
  return <>{children}</>;
}

/** The set of modules enabled for the current user's organization (RM-23). */
export function useModules(): ReadonlySet<ModuleKey> {
  return useContext(ModulesContext);
}

/** True when the module is enabled for the current user's organization (super-admin included). */
export function useModuleEnabled(key: ModuleKey): boolean {
  return useContext(ModulesContext).has(key);
}

/** Returns a checker: is this href open for the organization's enabled modules? (core paths: always) */
export function useIsPathEnabled(): (href: string) => boolean {
  const modules = useContext(ModulesContext);
  return useCallback((href: string) => isPathEnabled(href.split(/[?#]/)[0], modules), [modules]);
}

/** Renders children only when the module is enabled (same shape as PermissionGate). */
export function ModuleGate({ module: key, children }: { module: ModuleKey; children: React.ReactNode }) {
  const enabled = useContext(ModulesContext).has(key);
  if (!enabled) return null;
  return <>{children}</>;
}
