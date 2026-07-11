import { getReceivedLetters, getSentLetters } from "@/server/actions/letters";
import { LettersListClient } from "./_components/LettersListClient";

interface Props {
  searchParams: Promise<{ tab?: string }>;
}

export default async function LettersPage({ searchParams }: Props) {
  const sp  = await searchParams;
  const tab = sp.tab === "sent" ? "sent" : "received";

  const [received, sent] = await Promise.all([
    getReceivedLetters(),
    getSentLetters(),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <LettersListClient received={received} sent={sent} initialTab={tab} />
    </div>
  );
}
