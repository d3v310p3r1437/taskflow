import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getEvaluationConfig } from "@/server/actions/evaluation-config";
import { EvaluationConfigClient } from "./_components/EvaluationConfigClient";

export default async function EvaluationSettingsPage() {
  const perms = await getMyPermissions();
  const has = (k: string) => perms.includes("*") || perms.includes(k);
  if (!has("evaluation-config:read") && !has("evaluation-config:update")) redirect("/forbidden");

  const result = await getEvaluationConfig();
  if (!result.ok) redirect("/forbidden");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Үнэлгээний тохиргоо</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Гүйцэтгэлийн үнэлгээний нэгдсэн онооны жин болон A–F үнэлгээний босго. Нэгдсэн оноо нь санал — менежерийн
          эцсийн оноо албан ёсны. Өөрчлөлт дуусаагүй үнэлгээнд л нөлөөлнө.
        </p>
      </div>
      <EvaluationConfigClient initial={result.data} canEdit={has("evaluation-config:update")} />
    </div>
  );
}
