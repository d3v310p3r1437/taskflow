"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { updateHideBirthday } from "@/server/actions/my-profile";

export function BirthdayPrivacyToggle({ initialHide }: { initialHide: boolean }) {
  const [hide, setHide] = useState(initialHide);
  const [isPending, startTransition] = useTransition();

  function handleChange(val: boolean) {
    setHide(val);
    startTransition(async () => {
      const result = await updateHideBirthday(val);
      if (!result.ok) {
        setHide(!val);
        toast.error(result.error);
      }
    });
  }

  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label htmlFor="hide-birthday" className="text-sm font-medium cursor-pointer">
          Төрсөн өдрийг нуух
        </Label>
        <p className="text-xs text-muted-foreground">
          Асаасан үед таны төрсөн өдрийн баяр нийгмийн фийдэд гарахгүй.
        </p>
      </div>
      <Switch
        id="hide-birthday"
        checked={hide}
        onCheckedChange={handleChange}
        disabled={isPending}
      />
    </div>
  );
}
