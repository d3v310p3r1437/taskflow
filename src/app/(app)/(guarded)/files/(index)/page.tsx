import { PageHeader } from "@/components/shared/PageHeader";
import { getFolderContents } from "@/server/actions/file-repository";
import { guard, getMyPermissions, requireSession } from "@/lib/rbac";
import { FilesExplorer } from "../_components/files-explorer";

export default async function FilesPage() {
  const [contents, perms, session] = await guard(Promise.all([
    getFolderContents(undefined).then((r) => {
      if (!r.ok) throw new Error(r.error);
      return r.data;
    }),
    getMyPermissions(),
    requireSession(),
  ]));

  const canManage = perms.includes("*") || perms.includes("files:manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Файлын сан"
        description="Байгууллагын баримт бичиг, файлуудыг хавтасаар зохион байгуулна."
      />
      <FilesExplorer
        currentFolderId={undefined}
        breadcrumb={[{ id: null, name: "Нүүр" }]}
        folders={contents.folders}
        files={contents.files}
        canManage={canManage}
        currentUserId={session.user.id}
        isFilesAdmin={perms.includes("*") || perms.includes("files:admin")}
      />
    </div>
  );
}
