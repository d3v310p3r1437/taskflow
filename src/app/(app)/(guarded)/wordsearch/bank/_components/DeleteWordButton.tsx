"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deleteWord } from "@/server/actions/wordsearch-words";

interface Props {
  id:         string;
  word:       string;
  onDeleted:  () => void;
}

export function DeleteWordButton({ id, word, onDeleted }: Props) {
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        className="rounded p-1.5 text-muted-foreground hover:text-danger-emphasis hover:bg-destructive/10 transition-colors"
        title="Устгах"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Үг устгах уу?"
        description={`"${word.slice(0, 80)}" — энэ үг устгагдана.`}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => {
          const res = await deleteWord(id);
          if (!res.ok) { toast.error(res.error); return; }
          toast.success("Устгагдлаа.");
          setShowConfirm(false);
          onDeleted();
        }}
      />
    </>
  );
}
