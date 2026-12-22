import { QrPunchClient } from "../_components/QrPunchClient";

interface PageProps {
  searchParams: Promise<{ o?: string; t?: string }>;
}

/** MP-01: landing page of a scanned QR; the client component punches once on mount. */
export default async function AttendanceQrPage({ searchParams }: PageProps) {
  const { o, t } = await searchParams;
  return <QrPunchClient orgId={o ?? ""} token={t ?? ""} />;
}
