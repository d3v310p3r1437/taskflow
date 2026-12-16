import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getEvaluationConfig } from "@/server/actions/evaluation-config";
import { getMyModules } from "@/lib/modules/state";
import { MODULE_BY_KEY, softRequirementWarnings } from "@/lib/modules/registry";
import { EvaluationConfigClient } from "./_components/EvaluationConfigClient";

export default async function EvaluationSettingsPage() {
  const perms = await getMyPermissions();
  const has = (k: string) => perms.includes("*") || perms.includes(k);
  if (!has("evaluation-config:read") && !has("evaluation-config:update")) redirect("/forbidden");

  const result = await getEvaluationConfig();
  if (!result.ok) redirect("/forbidden");

  // RM-23: нэгдсэн онооны эх модуль (төлөвлөгөө / хурлын үүрэг) унтраалттай бол анхааруулна.
  const missing = softRequirementWarnings(await getMyModules())
    .filter((w) => w.module === "evaluations")
    .flatMap((w) => w.missing);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Үнэлгээний тохиргоо</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Гүйцэтгэлийн үнэлгээний нэгдсэн онооны жин болон A–F үнэлгээний босго. Нэгдсэн оноо нь санал — менежерийн
          эцсийн оноо албан ёсны. Өөрчлөлт дуусаагүй үнэлгээнд л нөлөөлнө.
        </p>
      </div>
      {missing.map((key) => (
        <p key={key} role="status" className="rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning-emphasis">
          {MODULE_BY_KEY.get(key)?.label ?? key} модуль идэвхгүй тул энэ шалгуурын жинг бусад шалгуурт хуваарилна.
        </p>
      ))}
      <EvaluationConfigClient initial={result.data} canEdit={has("evaluation-config:update")} />
    </div>
  );
}
