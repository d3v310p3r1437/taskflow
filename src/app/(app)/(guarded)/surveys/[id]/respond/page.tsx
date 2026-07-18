import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { getSurveyForResponse } from "@/server/actions/survey-take";
import { SurveyRespondClient } from "./_components/SurveyRespondClient";

export const metadata = { title: "Судалгаа бөглөх" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SurveyRespondPage({ params }: Props) {
  const { id } = await params;
  const result = await getSurveyForResponse(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <Link
          href="/surveys"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Судалгаа руу буцах
        </Link>
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-muted-foreground mb-3" />
          <p className="text-foreground font-medium">{result.error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/surveys"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Судалгаа руу буцах
      </Link>
      <SurveyRespondClient survey={result.data} />
    </div>
  );
}
