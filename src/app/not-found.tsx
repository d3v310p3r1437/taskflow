import { FileQuestion } from "lucide-react";
import { StatusScreen } from "@/components/shared/StatusScreen";

/** 9.4: unknown URL (outside the app shell) — replaces Next's English 404. */
export default function NotFound() {
  return (
    <StatusScreen
      icon={FileQuestion}
      title="Хуудас олдсонгүй"
      description="Таны хайсан хуудас байхгүй, эсвэл зөөгдсөн байна. Хаягаа шалгана уу."
      fullScreen
    />
  );
}
