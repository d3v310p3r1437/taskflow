import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { getFolderContents, getFolderPath } from "@/server/actions/file-repository";
import { guard, getMyPermissions, requireSession, AuthError } from "@/lib/rbac";
import { FilesExplorer } from "../_components/files-explorer";

interface Props {
  params: Promise<{ folderId: string }>;
}

export default async function FolderPage({ params }: Props) {
  const { folderId } = await params;

  const [contentsResult, breadcrumb, perms, session] = await guard(Promise.all([
    getFolderContents(folderId).then((r) => {
      if (!r.ok) {
        if (r.error === "Хавтас олдсонгүй.") return null;
        if (r.error === "Хандах эрхгүй.") throw new AuthError("FORBIDDEN", "");
        throw new Error(r.error);
      }
      return r.data;
    }),
    getFolderPath(folderId),
    getMyPermissions(),
    requireSession(),
  ]));

  if (!contentsResult) notFound();

  const canManage = perms.includes("*") || perms.includes("files:manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Файлын сан"
        description="Байгууллагын баримт бичиг, файлуудыг хавтасаар зохион байгуулна."
      />
      <FilesExplorer
        currentFolderId={folderId}
        breadcrumb={breadcrumb}
        folders={contentsResult.folders}
        files={contentsResult.files}
        canManage={canManage}
        currentUserId={session.user.id}
        isFilesAdmin={perms.includes("*") || perms.includes("files:admin")}
      />
    </div>
  );
}
