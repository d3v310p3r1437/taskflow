"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import type { MediaItem } from "@/server/actions/feed";
import { cn } from "@/lib/utils";
import { MediaViewer } from "./MediaViewer";

interface Props {
  media: MediaItem[];
}

const MAX_VISIBLE = 4;

export function MediaGrid({ media }: Props) {
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);

  if (media.length === 0) return null;

  const visible  = media.slice(0, MAX_VISIBLE);
  const overflow = media.length - MAX_VISIBLE;
  const count    = visible.length;

  function openViewer(idx: number) {
    setViewerIdx(idx);
  }

  return (
    <>
      <div
        className={cn(
          "grid gap-0.5",
          count === 1 && "grid-cols-1",
          count === 2 && "grid-cols-2",
          count === 3 && "grid-cols-2",
          count >= 4 && "grid-cols-2",
        )}
      >
        {visible.map((item, i) => {
          const isLast     = i === MAX_VISIBLE - 1 && overflow > 0;
          const rowSpan    = count === 3 && i === 0;   // left tall cell for 3-grid
          const aspectCls  = count === 1 ? "aspect-video max-h-96" : "aspect-square";

          return (
            <div
              key={item.id}
              className={cn(
                "relative overflow-hidden cursor-pointer group",
                rowSpan && "row-span-2",
              )}
              onClick={() => openViewer(i)}
            >
              {item.fileType === "video" ? (
                <>
                  <video
                    src={item.fileUrl}
                    className={cn("w-full h-full object-cover", aspectCls)}
                    muted
                    preload="metadata"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/40 transition-colors">
                    <div className="h-10 w-10 rounded-full bg-white/80 flex items-center justify-center">
                      <Play className="h-5 w-5 text-black ml-0.5" />
                    </div>
                  </div>
                </>
              ) : (
                <img
                  src={item.fileUrl}
                  alt={item.fileName}
                  className={cn("w-full h-full object-cover group-hover:opacity-95 transition-opacity", aspectCls)}
                />
              )}

              {/* Overflow overlay on last cell */}
              {isLast && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-2xl font-bold">
                  +{overflow + 1}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Lightbox */}
      {viewerIdx !== null && (
        <MediaViewer
          media={media}
          startIdx={viewerIdx}
          onClose={() => setViewerIdx(null)}
        />
      )}
    </>
  );
}
