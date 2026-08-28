import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/rbac";
import { getCrosswordDetail } from "@/server/actions/crossword";
import { CrosswordDetailClient } from "./_components/CrosswordDetailClient";

export const metadata = { title: "Үгийн сүлжээ дэлгэрэнгүй" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function CrosswordDetailPage({ params }: Props) {
  try {
    await requirePermission("crossword:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;

  const result = await getCrosswordDetail(id);
  if (!result.ok) redirect("/crossword/manage");

  return <CrosswordDetailClient crossword={result.data} />;
}
