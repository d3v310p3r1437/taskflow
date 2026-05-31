"use client";

import { createContext, useContext } from "react";

const PermissionsContext = createContext<string[]>([]);

export function PermissionsProvider({
  permissions,
  children,
}: {
  permissions: string[];
  children: React.ReactNode;
}) {
  return (
    <PermissionsContext.Provider value={permissions}>
      {children}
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
