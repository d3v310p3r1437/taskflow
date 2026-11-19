"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { markLetterRead } from "@/server/actions/letters";

/** LET-003: marks the letter read once it is actually shown (not during the server render). */
export function MarkLetterRead({ letterId }: { letterId: string }) {
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void markLetterRead(letterId).then((r) => {
      if (r.ok) router.refresh(); // sidebar / list unread count
    });
  }, [letterId, router]);
  return null;
}
