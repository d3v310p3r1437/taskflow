import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getMyPermissions, getSessionOrgId } from "@/lib/rbac";
import { isManagementUser, getProfileStatus } from "@/lib/leave-guard";
import { checkComplianceGate, isComplianceExempt } from "@/lib/compliance-guard";

export default async function GuardedLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session?.user?.id) redirect("/login");

  const profileStatus = await getProfileStatus(session.user.id);
  if (profileStatus === "on_leave") {
    const permissions = await getMyPermissions();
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
  const pathname = hdrs.get("x-pathname") ?? "";
  const onQuizPath = pathname === "/quiz" || pathname.startsWith("/quiz/");
  if (!onQuizPath) {
    const permissions = await getMyPermissions();
    if (!isComplianceExempt(permissions)) {
      // orgId авахад алдаа гарвал fail-open (redirect хийхгүй) — буруу түгжихээс ажиллах нь чухал.
      // redirect() нь throw хийдэг тул try-ийн ГАДНА байрлуулна.
      let orgId = "";
      try {
        orgId = await getSessionOrgId();
      } catch {
        orgId = "";
      }
      const blocking = orgId ? await checkComplianceGate(session.user.id, orgId) : null;
      if (blocking) redirect("/quiz");
    }
  }

  return <>{children}</>;
}
