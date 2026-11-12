import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";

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
          const [user] = await db
            .select({ isActive: schema.users.isActive })
            .from(schema.users)
            .where(eq(schema.users.email, email))
            .limit(1);
          if (user && !user.isActive) {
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
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5,
    },
  },
  trustedOrigins: [process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"],
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
