import { FileQuestion } from "lucide-react";
import { StatusScreen } from "@/components/shared/StatusScreen";

/** 9.4: notFound() inside a guarded page (deleted / other-org record) — app shell stays. */
export default function GuardedNotFound() {
  return (
    <StatusScreen
      icon={FileQuestion}
      title="Бичлэг олдсонгүй"
      description="Энэ бичлэг устгагдсан, эсвэл танд харагдах хүрээнд байхгүй байна."
    />
  );
}
