import Link from "next/link";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requirePermission, isSuperAdmin, guard } from "@/lib/rbac";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { UserForm } from "../_components/UserForm";

export default async function NewUserPage() {
  // SEC-003: the form was reachable by URL without users:create.
  const session = await guard(requirePermission("users:create"));
  const superAdmin = await isSuperAdmin(session.user.id);
  const organizations = superAdmin ? await guard(getOrganizationsLight()) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Нэвтрэх эрх нэмэх"
        description="Ажилтны профайлгүй нэвтрэх эрх (жишээ нь систем, үйлчилгээний данс)"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: "Нэмэх" },
        ]}
      />
      {/* PC-20 (A, D-10): employees are created from HR — this form is for login-only accounts */}
      <div role="note" className="flex items-start gap-2 rounded-lg border border-info/30 bg-info-subtle px-4 py-3 text-sm text-info-emphasis">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          Ажилтан бүртгэх бол{" "}
          <Link href="/hr/new" className="font-medium underline underline-offset-2">
            Хүний нөөц → Шинэ ажилтан
          </Link>{" "}
          ашиглана уу — нэвтрэх эрх, профайл, томилгоо нэг дор үүснэ.
        </p>
      </div>
      <UserForm isSuperAdmin={superAdmin} organizations={organizations} />
    </div>
  );
}
