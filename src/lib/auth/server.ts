import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { and, eq, sql } from "drizzle-orm";
import { db, dbSystem } from "@/db";
import * as schema from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";

// Local copy of the super-admin test (src/lib/rbac imports this module, so it can't be imported here).
async function isSuperAdminUser(userId: string): Promise<boolean> {
  // dbSystem: runs in the sign-in hook, before any session/org context exists.
  const [row] = await dbSystem
    .select({ id: schema.roles.id })
    .from(schema.userRoles)
    .innerJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
    .where(and(eq(schema.userRoles.userId, userId), eq(schema.roles.isSystem, true), eq(schema.roles.name, "super-admin")))
    .limit(1);
  return !!row;
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...(({ experimental: { joins: true } } as any)),
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    // Accounts are created by admins/HR inside the app; the public sign-up endpoint stays closed (AUTH-008).
    disableSignUp: true,
  },
  // Explicit so it is on in every environment (Better-Auth's default limits, e.g. sign-in 3 req / 10 s per IP).
  rateLimit: { enabled: true },
  user: {
    // Declared so Better-Auth's schema check (1.7+) knows this required column exists.
    // Users are created by the app, never through Better-Auth input; not exposed on the session.
    additionalFields: {
      organizationId: { type: "string", required: true, input: false, returned: false },
    },
  },
  hooks: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    before: async (ctx: any) => {
      if (ctx.path === "/sign-in/email") {
        const email = ctx.body?.email as string | undefined;
        if (email) {
          // Case-insensitive like Better-Auth's own lookup (SEC-004: "FORMER.a@…" bypassed this check).
          const [user] = await db
            .select({ id: schema.users.id, isActive: schema.users.isActive, orgActive: schema.organizations.isActive })
            .from(schema.users)
            .leftJoin(schema.organizations, eq(schema.users.organizationId, schema.organizations.id))
            .where(sql`lower(${schema.users.email}) = ${email.trim().toLowerCase()}`)
            .limit(1);
          // Inactive organization blocks its users too, except a super-admin (Q-22).
          const blockedByOrg = !!user && user.orgActive === false && !(await isSuperAdminUser(user.id));
          if (user && (!user.isActive || blockedByOrg)) {
            throw new APIError("FORBIDDEN", {
              message: "Таны бүртгэл идэвхгүй байна. Байгууллагын администратортай холбогдоно уу.",
            });
          }
        }
      }

      if (ctx.path === "/sign-out") {
        try {
          // auth.api.getSession is safe here — hooks run at request time, not definition time
          const sessionData = await auth.api.getSession({ headers: ctx.headers });
          if (sessionData?.user?.id) {
            const [user] = await db
              .select({
                organizationId: schema.users.organizationId,
                name:           schema.users.name,
              })
              .from(schema.users)
              .where(eq(schema.users.id, sessionData.user.id))
              .limit(1);
            if (user) {
              void writeAuditLog({
                organizationId: user.organizationId,
                actorUserId:    sessionData.user.id,
                actorName:      user.name ?? null,
                action:         "auth.logout",
                targetType:     "session",
                summary:        `${user.name ?? "Хэрэглэгч"} системээс гарлаа`,
              });
            }
          }
        } catch {
          // Logout audit failures must not block sign-out
        }
      }
    },
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          // Update lastLoginAt first so it always runs even if the user fetch below fails
          await db
            .update(schema.users)
            .set({ lastLoginAt: new Date() })
            .where(eq(schema.users.id, session.userId));

          const [user] = await db
            .select({
              organizationId: schema.users.organizationId,
              name:           schema.users.name,
            })
            .from(schema.users)
            .where(eq(schema.users.id, session.userId))
            .limit(1);

          if (user) {
            void writeAuditLog({
              organizationId: user.organizationId,
              actorUserId:    session.userId,
              actorName:      user.name ?? null,
              action:         "auth.login",
              targetType:     "session",
              summary:        `${user.name ?? "Хэрэглэгч"} системд нэвтэрлээ`,
            });
          }
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24,     // refresh if older than 1 day
    // Off: a cached session cookie kept revoked sessions alive for up to 5 minutes (Q-23,
    // AUTH-001 — a stolen cookie could still run forceChangePassword after an admin reset).
    cookieCache: { enabled: false },
  },
  trustedOrigins: [process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"],
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
