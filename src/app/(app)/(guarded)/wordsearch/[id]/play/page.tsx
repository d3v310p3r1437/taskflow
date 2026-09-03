import { redirect } from "next/navigation";
import { getWordSearchPlayGrid } from "@/server/actions/wordsearch-play";
import { requireSession } from "@/lib/rbac";
import { WordSearchPlayGrid } from "./_components/WordSearchPlayGrid";

interface Props {
  searchParams: Promise<{ a?: string }>;
}

export const metadata = { title: "Үг олдог тоглох" };

export default async function WordSearchPlayPage({ searchParams }: Props) {
  const { a: attemptId } = await searchParams;
  if (!attemptId) redirect("/quiz");

  const [session, result] = await Promise.all([requireSession(), getWordSearchPlayGrid(attemptId)]);
  // Аль хэдийн "submitted" болсон бол (жишээ нь admin "Хаах" дараад автоматаар дуусгасан)
  // /quiz биш ШУУД үр дүнгийн хуудас руу чиглүүлнэ — хэрэглэгч оноогоо шууд харна
  // (буруу/танихгүй attemptId бол тэр хуудас өөрөө /quiz руу чиглүүлнэ).
  if (!result.ok) redirect(`/wordsearch/attempts/${attemptId}`);

  return <WordSearchPlayGrid grid={result.data} meUserId={session.user.id} />;
}
