import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { and, eq, sql } from "drizzle-orm";
import { dbSystem } from "@/db";
import * as schema from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { notifySystem } from "@/lib/notify";
import { beforeSignInAttempt, lockedMessage, LOCK_MINUTES, MAX_FAILED_SIGN_INS, type AttemptDecision } from "@/lib/auth/lockout";
import { withOrg } from "@/db/with-org";
import { usersWithPermission } from "@/server/queries/permission-holders";

type LockUser = { id: string; organizationId: string; name: string | null };

/**
 * D-26: count this sign-in attempt BEFORE the password is checked, row-locked so parallel
 * requests serialize (4.2 review). Returns the decision, or null for an unknown e-mail.
 */
async function registerSignInAttempt(email: string): Promise<{ user: LockUser; decision: AttemptDecision } | null> {
  // dbSystem (RM-07 3b): runs before sign-in — no session, so the routed db would see no users row
  // (users is under RLS) and the lockout would silently stop counting.
  return dbSystem.transaction(async (tx) => {
    const [u] = await tx
      .select({
        id: schema.users.id,
        organizationId: schema.users.organizationId,
        name: schema.users.name,
        failedLoginCount: schema.users.failedLoginCount,
        lockedUntil: schema.users.lockedUntil,
      })
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${email}`)
      .for("update");
    if (!u) return null;
    const decision = beforeSignInAttempt({ failedCount: u.failedLoginCount, lockedUntil: u.lockedUntil });
    if (decision.kind === "proceed") {
      await tx.update(schema.users).set({ failedLoginCount: decision.failedCount }).where(eq(schema.users.id, u.id));
    } else if (decision.kind === "lockedNow") {
      await tx.update(schema.users)
        .set({ failedLoginCount: 0, lockedUntil: decision.lockedUntil })
        .where(eq(schema.users.id, u.id));
    }
    return { user: { id: u.id, organizationId: u.organizationId, name: u.name }, decision };
  });
}

/** D-26: audit the lock and notify the user; admins at most once an hour per user (no spam). */
async function onAccountLocked(user: LockUser): Promise<void> {
  try {
    const [recent] = await withOrg(user.organizationId, (tx) => tx
      .select({ id: schema.auditLogs.id })
      .from(schema.auditLogs)
      .where(and(
        eq(schema.auditLogs.action, "auth.locked"),
        eq(schema.auditLogs.targetId, user.id),
        sql`${schema.auditLogs.createdAt} > now() - interval '1 hour'`,
      ))
      .limit(1));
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
    void notifySystem({
      organizationId: user.organizationId,
      userIds:        [user.id],
      type:           "auth_locked",
      title:          "Бүртгэл түр түгжигдлээ",
      body:           `Таны бүртгэлд олон удаа буруу нууц үгээр нэвтрэх оролдлого хийгдсэн тул ${LOCK_MINUTES} минут түгжигдлээ. Та өөрөө биш бол администраторт мэдэгдэнэ үү.`,
    });
    if (recent) return;
    const admins = await usersWithPermission(user.organizationId, "users:update");
    void notifySystem({
      organizationId: user.organizationId,
      userIds:        admins.filter((id) => id !== user.id),
      type:           "auth_locked",
      title:          "Хэрэглэгчийн бүртгэл түгжигдлээ",
      body:           `${user.name || "Хэрэглэгч"}-ийн бүртгэл олон удаагийн буруу нууц үгийн улмаас ${LOCK_MINUTES} минут түгжигдлээ.`,
      link:           `/users/${user.id}/edit`,
    });
  } catch (err) {
    console.error("[auth] lock notice failed:", err);
  }
}

/** Audit a wrong password for an existing account (counting happened in the before-hook). */
async function auditFailedSignIn(email: string): Promise<void> {
  try {
    // dbSystem (RM-07 3b): a failed sign-in has no session / org context.
    const [u] = await dbSystem
      .select({ id: schema.users.id, organizationId: schema.users.organizationId, name: schema.users.name, failedLoginCount: schema.users.failedLoginCount })
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${email}`)
      .limit(1);
    if (!u) return;
    void writeAuditLog({
      organizationId: u.organizationId,
      actorUserId:    u.id,
      actorName:      u.name ?? null,
      action:         "auth.login_failed",
      targetType:     "user",
      targetId:       u.id,
      targetLabel:    u.name ?? null,
      summary:        `Нэвтрэлт амжилтгүй (буруу нууц үг), ${u.failedLoginCount}/${MAX_FAILED_SIGN_INS} оролдлого`,
      result:         "failure",
    });
  } catch (err) {
    console.error("[auth] failed sign-in audit failed:", err);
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
  // dbSystem (D-45): Better-Auth reads password hashes / session tokens, which the app role cannot
  // (column grants in migrations/phase8b-auth-grants.sql). No org context exists before sign-in.
  database: drizzleAdapter(dbSystem, {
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
          // dbSystem (RM-07 3b): before sign-in there is no org context — through the routed db
          // users/organizations (RLS) would return nothing and this inactive-account check would pass.
          const [user] = await dbSystem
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
          // D-26: count the attempt before the password is checked; refuse while locked
          if (user) {
            const attempt = await registerSignInAttempt(email.trim().toLowerCase());
            if (attempt && attempt.decision.kind === "lockedNow") void onAccountLocked(attempt.user);
            if (attempt && attempt.decision.kind !== "proceed") {
              throw new APIError("FORBIDDEN", { message: lockedMessage(attempt.decision.lockedUntil) });
            }
          }
        }
      }

      if (ctx.path === "/sign-out") {
        try {
          // auth.api.getSession is safe here — hooks run at request time, not definition time
          const sessionData = await auth.api.getSession({ headers: ctx.headers });
          if (sessionData?.user?.id) {
            // dbSystem: Better-Auth hook — keep auth hooks independent of the request org routing.
            const [user] = await dbSystem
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
    // createAuthMiddleware is required here: Better-Auth reads `.headers` from an after-hook's
    // result, so a bare async function returning undefined breaks every auth request (e2e).
    after: createAuthMiddleware(async (ctx) => {
      // D-26: a wrong password comes back as an UNAUTHORIZED APIError from /sign-in/email
      if (ctx.path !== "/sign-in/email") return;
      const returned = ctx.context.returned;
      const email = (ctx.body?.email as string | undefined)?.trim().toLowerCase();
      if (email && returned instanceof APIError && returned.statusCode === 401) {
        await auditFailedSignIn(email);
      }
    }),
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          // Update lastLoginAt first so it always runs even if the user fetch below fails;
          // a successful sign-in also clears the D-26 failure counter and any expired lock.
          // dbSystem (RM-07 3b): the sign-in request carries no session cookie yet → no org context.
          await dbSystem
            .update(schema.users)
            .set({ lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null })
            .where(eq(schema.users.id, session.userId));

          const [user] = await dbSystem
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
