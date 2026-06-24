"use client";

import { useRef, useTransition } from "react";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { uploadEmployeePhoto } from "@/server/actions/hr-file-upload";

interface Props {
  profileId: string;
}

export function PhotoUploadButton({ profileId }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой");
      return;
    }

    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("file", file);
        const result = await uploadEmployeePhoto(profileId, fd);
        if (!result.ok) {
          toast.error(result.error);
        } else {
          toast.success("Зураг шинэчлэгдлээ");
          router.refresh();
        }
      } catch {
        toast.error("Зураг хуулахад алдаа гарлаа. Дахин оролдоно уу.");
      }
    });
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleChange}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-50"
        title="Зураг солих"
      >
        {isPending
          ? <Loader2 className="h-5 w-5 animate-spin text-white" />
          : <Camera className="h-5 w-5 text-white" />
        }
      </button>
    </>
  );
}
