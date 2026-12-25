import { InstallGuide } from "@/components/pwa/InstallGuide";
import { PageHeader } from "@/components/shared";

export default function InstallPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Утсандаа суулгах" description="TaskFlow-г утасныхаа дэлгэцээс апп шиг нээнэ. Апп дэлгүүр шаардахгүй, шинэчлэлт нь өөрөө орно." />
      <InstallGuide />
    </div>
  );
}
