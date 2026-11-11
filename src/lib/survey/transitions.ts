// Судалгааны төлөв шилжилтийн серверийн шалгалт — survey.ts (publishSurvey/closeSurvey)-аас
// гаргасан. Алдаа байвал мессеж, зөвшөөрөгдвөл null.

export function publishSurveyStatusError(status: string): string | null {
  if (status !== "draft") return "Зөвхөн ноорог судалгааг нийтлэх боломжтой.";
  return null;
}

export function closeSurveyStatusError(status: string): string | null {
  if (status === "closed") return "Судалгаа аль хэдийн хаагдсан байна.";
  return null;
}
