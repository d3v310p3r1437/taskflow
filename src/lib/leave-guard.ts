const MANAGEMENT_PERMS = [
  "hr:read", "hr:write", "hr:read:unit",
  "organizations:update", "organizations:list",
  "users:list", "roles:list", "positions:list",
  "meeting:manage", "meeting:evaluate",
  "tasks:assign",
  "leave:manage", "leave:manage:unit",
  "plans:manage",
  "evaluations:create", "evaluation-config:update",
  "safety:manage", "safety:manage:unit",
  "briefing:report:unit",
] as const;

export function isManagementUser(permissions: string[]): boolean {
  return permissions.includes("*") || MANAGEMENT_PERMS.some((p) => permissions.includes(p));
}
