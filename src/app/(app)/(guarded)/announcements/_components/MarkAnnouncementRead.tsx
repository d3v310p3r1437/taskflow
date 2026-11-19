"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { markAnnouncementRead } from "@/server/actions/announcements";

/** ANN-007: marks the announcement read once it is actually shown (not during the server render). */
export function MarkAnnouncementRead({ announcementId }: { announcementId: string }) {
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void markAnnouncementRead(announcementId).then(() => router.refresh()); // sidebar unread count
  }, [announcementId, router]);
  return null;
}
