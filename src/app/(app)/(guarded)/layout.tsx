import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getMyPermissions, getSessionOrgId, getActiveSession } from "@/lib/rbac";
import { isManagementUser, getProfileStatus } from "@/lib/leave-guard";
import { checkComplianceGate, isComplianceExempt } from "@/lib/compliance-guard";
import { isQuizTakerOnly, isQuizTakerAllowedPath } from "@/lib/quiz-taker-guard";

export default async function GuardedLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const session = await getActiveSession(hdrs, { allowPendingPasswordChange: true });
  if (!session?.user?.id) redirect("/login");

  const pathname = hdrs.get("x-pathname") ?? "";
  const permissions = await getMyPermissions();

  // ── 🔴 Тест өгөгч (quiz:take) хандалтын хаалт — ДОТОР ДАВХАРГА (defense in depth) ──
  // ЗӨВХӨН тест өгөх эрхтэй (өөр ямар ч эрхгүй) хэрэглэгчийг зөвшөөрөгдсөн замаас гадуур бол
  // /quiz руу чиглүүлнэ. Гол enforcement нь ГАДНА талын (app)/layout-д (бүх апп хуудсыг + /my-profile
  // хамардаг); энэ нь ижил allowlist функцээр давхар хамгаалалт хийж бүх (guarded) module route-ыг
  // барина — шинэ хуудас нэмэгдэхэд тусад нь бичих ШААРДЛАГАГҮЙ. Логик: src/lib/quiz-taker-guard.ts.
  if (isQuizTakerOnly(permissions) && !isQuizTakerAllowedPath(pathname)) {
    redirect("/quiz");
  }

  const profileStatus = await getProfileStatus(session.user.id);
  if (profileStatus === "on_leave") {
    if (!isManagementUser(permissions)) {
      redirect("/my-profile");
    }
  }

  // ── Compliance gate (заавал тест) — БОЛГООМЖТОЙ ──
  // Тэнцэх эцсийн хугацаа хэтэрсэн, тэнцээгүй ажилтныг зөвхөн /quiz руу хязгаарлана.
  //  - УДИРДЛАГА (super-admin / quiz:manage / org-admin) ХЭЗЭЭ Ч хаагдахгүй — тэд
  //    compliance тест удирдаж, ажилчдаа хянадаг (isComplianceExempt).
  //  - /quiz болон дэд зам (тест өгөх/дүн) ЗӨВШӨӨРНӨ — эс бол тест ч өгч чадахгүй,
  //    redirect loop үүснэ. Тиймээс /quiz дээр байхад шалгахгүй.
  //  - checkComplianceGate нь fail-safe (алдвал null → нээх).
  const onQuizPath = pathname === "/quiz" || pathname.startsWith("/quiz/");
  if (!onQuizPath) {
    if (!isComplianceExempt(permissions)) {
      // orgId авахад алдаа гарвал fail-open (redirect хийхгүй) — буруу түгжихээс ажиллах нь чухал.
      // redirect() нь throw хийдэг тул try-ийн ГАДНА байрлуулна.
      let orgId = "";
      try {
        orgId = await getSessionOrgId();
      } catch (err) {
        console.error("[compliance-gate] org lookup failed — access left open:", err); // QUIZ-007
        orgId = "";
      }
      const blocking = orgId ? await checkComplianceGate(session.user.id, orgId) : null;
      if (blocking) redirect("/quiz");
    }
  }

  return <>{children}</>;
}
