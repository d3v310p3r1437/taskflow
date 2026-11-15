import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { and, eq, sql } from "drizzle-orm";
import { db, dbSystem } from "@/db";
import * as schema from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { notifySystem } from "@/lib/notify";
import { afterFailedSignIn, isLocked, lockedMessage, LOCK_MINUTES } from "@/lib/auth/lockout";
import { usersWithPermission } from "@/server/queries/permission-holders";

/**
 * D-26: count a wrong password for an existing account; on the 5th, lock it for 15 minutes,
 * audit it and tell the user and the organization's user admins. Never throws.
 */
async function recordFailedSignIn(email: string): Promise<void> {
  try {
    const result = await db.transaction(async (tx) => {
      const [u] = await tx
        .select({
          id: schema.users.id,
          organizationId: schema.users.organizationId,
          name: schema.users.name,
          failedLoginCount: schema.users.failedLoginCount,
        })
        .from(schema.users)
        .where(sql`lower(${schema.users.email}) = ${email}`)
        .for("update");
      if (!u) return null;
      const next = afterFailedSignIn(u.failedLoginCount);
      await tx
        .update(schema.users)
        .set({ failedLoginCount: next.failedCount, ...(next.lockedNow ? { lockedUntil: next.lockedUntil } : {}) })
        .where(eq(schema.users.id, u.id));
      return { user: u, next };
    });
    if (!result) return;
    const { user, next } = result;
    void writeAuditLog({
      organizationId: user.organizationId,
      actorUserId:    user.id,
      actorName:      user.name ?? null,
      action:         "auth.login_failed",
      targetType:     "user",
      targetId:       user.id,
      targetLabel:    user.name ?? null,
      summary:        `Нэвтрэлт амжилтгүй (буруу нууц үг)${next.lockedNow ? "" : `, ${next.failedCount}-р оролдлого`}`,
      result:         "failure",
    });
    if (next.lockedNow) {
      void writeAuditLog({
        organizationId: user.organizationId,
        actorUserId:    user.id,
        actorName:      user.name ?? null,
        action:         "auth.locked",
        targetType:     "user",
        targetId:       user.id,
        targetLabel:    user.name ?? null,
        summary:        `Олон удаа буруу нууц үг оруулсан тул бүртгэл ${LOCK_MINUTES} минут түгжигдлээ`,
        result:         "failure",
      });
      const admins = await usersWithPermission(user.organizationId, "users:update");
      void notifySystem({
        organizationId: user.organizationId,
        userIds:        [user.id],
        type:           "auth_locked",
        title:          "Бүртгэл түр түгжигдлээ",
        body:           `Таны бүртгэлд олон удаа буруу нууц үгээр нэвтрэх оролдлого хийгдсэн тул ${LOCK_MINUTES} минут түгжигдлээ. Та өөрөө биш бол администраторт мэдэгдэнэ үү.`,
      });
      void notifySystem({
        organizationId: user.organizationId,
        userIds:        admins.filter((id) => id !== user.id),
        type:           "auth_locked",
        title:          "Хэрэглэгчийн бүртгэл түгжигдлээ",
        body:           `${user.name || "Хэрэглэгч"}-ийн бүртгэл олон удаагийн буруу нууц үгийн улмаас ${LOCK_MINUTES} минут түгжигдлээ.`,
        link:           `/users/${user.id}/edit`,
      });
    }
  } catch (err) {
    console.error("[auth] failed to record a failed sign-in:", err);
  }
}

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

/** Sign-in rate limit per client IP (and per shared NAT IP). See the rateLimit comment below. */
export const SIGN_IN_RATE_LIMIT = { window: 60, max: 60 } as const;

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
  // Explicit so it is on in every environment. Memory storage = per process (single Docker instance).
  // Sign-in is sized for ~200 users behind ONE address: Docker Desktop's port-forwarding NAT can
  // make every client appear as the same gateway IP, and Better-Auth's default (3 req / 10 s per IP)
  // would then lock the whole organization out at a morning login peak. Trade-off: if clients do
  // keep distinct IPs, one attacker IP gets 60 guesses/min instead of 18. See SIGN_IN_RATE_LIMIT.
  rateLimit: {
    enabled: true,
    customRules: {
      "/sign-in/email": SIGN_IN_RATE_LIMIT,
      // Read-only session probe from the header's useSession() on every page load / tab focus;
      // a shared NAT IP would exceed the default 100 / 10 s. No more exposed than a page load.
      "/get-session": false,
    },
  },
  advanced: {
    ipAddress: {
      // Only X-Forwarded-For, and only because src/proxy.ts strips the client-sent value so Next
      // refills it from the TCP socket. With a reverse proxy in front: keep the header, set
      // trustedProxies to the proxy address, and stop stripping in the proxy.
      ipAddressHeaders: ["x-forwarded-for"],
    },
  },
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
            .select({
              id: schema.users.id,
              isActive: schema.users.isActive,
              orgActive: schema.organizations.isActive,
              lockedUntil: schema.users.lockedUntil,
            })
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
          // D-26: while locked the password is not even checked
          if (user && isLocked(user.lockedUntil)) {
            throw new APIError("FORBIDDEN", { message: lockedMessage(user.lockedUntil!) });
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    after: async (ctx: any) => {
      // D-26: a wrong password comes back as an UNAUTHORIZED APIError from /sign-in/email
      if (ctx.path !== "/sign-in/email") return;
      const returned = ctx.context?.returned;
      const email = (ctx.body?.email as string | undefined)?.trim().toLowerCase();
      if (email && returned instanceof APIError && returned.statusCode === 401) {
        await recordFailedSignIn(email);
      }
    },
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          // Update lastLoginAt first so it always runs even if the user fetch below fails;
          // a successful sign-in also clears the D-26 failure counter and any expired lock
          await db
            .update(schema.users)
            .set({ lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null })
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
