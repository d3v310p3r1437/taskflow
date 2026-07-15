import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { users, organizations } from "@/db/schema";
import { and, eq } from "drizzle-orm";

interface Params {
  params: Promise<{ attemptId: string }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { attemptId } = await params;

  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }

  const userId = session.user.id;

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!userRow) return new NextResponse("Хэрэглэгч олдсонгүй.", { status: 404 });

  const orgId = userRow.organizationId;

  const [attempt] = await db
    .select({
      id:          quizAttempts.id,
      userId:      quizAttempts.userId,
      quizId:      quizAttempts.quizId,
      percentage:  quizAttempts.percentage,
      passed:      quizAttempts.passed,
      status:      quizAttempts.status,
      submittedAt: quizAttempts.submittedAt,
    })
    .from(quizAttempts)
    .where(and(
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.organizationId, orgId),
    ))
    .limit(1);

  if (!attempt) return new NextResponse("Оролдлого олдсонгүй.", { status: 404 });
  if (attempt.userId !== userId) return new NextResponse("Хандах эрхгүй.", { status: 403 });
  if (!attempt.passed) return new NextResponse("Тест тэнцээгүй байна.", { status: 403 });
  if (attempt.status === "in_progress") return new NextResponse("Тест дуусаагүй байна.", { status: 400 });

  const [quiz] = await db
    .select({
      title:              quizzes.title,
      passThreshold:      quizzes.passThreshold,
      certificateEnabled: quizzes.certificateEnabled,
    })
    .from(quizzes)
    .where(and(eq(quizzes.id, attempt.quizId), eq(quizzes.organizationId, orgId)))
    .limit(1);

  if (!quiz) return new NextResponse("Тест олдсонгүй.", { status: 404 });
  if (!quiz.certificateEnabled) return new NextResponse("Гэрчилгээ идэвхгүй байна.", { status: 403 });

  const [orgRow] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);

  const [userInfo] = await db
    .select({
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return NextResponse.json({
    userName:    `${userInfo?.lastName ?? ""} ${userInfo?.firstName ?? ""}`.trim(),
    quizTitle:   quiz.title,
    percentage:  attempt.percentage,
    passThreshold: quiz.passThreshold,
    issuedAt:    attempt.submittedAt ?? new Date(),
    orgName:     orgRow?.name ?? "",
  });
}
