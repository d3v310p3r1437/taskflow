"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export interface WordFoundToastItem { id: string; name: string }

interface StackProps {
  toasts: WordFoundToastItem[];
  onExpire: (id: string) => void;
}

const BUBBLE_DURATION_MS = 2200;

// Ярианы хөөс (speech bubble) маягийн мэдэгдэл — гол пилл дор жижиг эргэсэн дөрвөлжин
// "сүүл"-тэй (доод-баруун булангаас "гарч ирж буй" мэт). Нэг CSS keyframe animation
// (pop-in → богино хугацаанд хөвж дээшлэх → бүдгэрч алга болох) — JS-ийн 3 тусдаа
// setTimeout-той харьцуулахад `onAnimationEnd`-д шууд уяж арилгадаг тул drift-гүй, илүү
// найдвартай.
function Toast({ item, onExpire }: { item: WordFoundToastItem; onExpire: (id: string) => void }) {
  return (
    <div
      className="wordsearch-bubble relative rounded-2xl rounded-br-sm border border-border bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-lg backdrop-blur-sm"
      onAnimationEnd={() => onExpire(item.id)}
    >
      <span className="text-primary">{item.name}</span>{" "}
      <span className="text-green-600 dark:text-green-400">+1</span>
      <span
        aria-hidden
        className="absolute -bottom-1.5 right-3 h-3 w-3 rotate-45 rounded-[2px] border-b border-r border-border bg-card/95"
      />
    </div>
  );
}

// ЧУХАЛ (2026-09-04 засвар): `position: fixed` ч гэсэн DOM-ийн parent chain дэх
// `overflow-hidden`/`overflow-auto` ancestor (app-shell.tsx-ийн main wrapper) РЕНДЕРИЙН
// түвшинд clip хийдэг (viewport-той харьцангуй БАЙРЛАЛ тооцоологдох нь тусдаа асуудал,
// paint clipping өөр) — тул toast харагдахгүй болдог байсан. `document.body`-д шууд
// Portal-аар зурж, АЛЬ ч ancestor-ийн overflow-той хамааралгүй болгов.
//
// 2026-09-15: тоглох хуудас (WordSearchPlayGrid) БОЛОН үр дүнгийн хуудас
// (WordSearchResultClient) хоёулаа ашигладаг тул wordsearch feature-ийн ЕРӨНХИЙ _components
// фолдерт зөөв (feature-specific, 2 өөр route-ийн хооронд хуваалцдаг тул `wordsearch/[id]/play/`
// дор колоцлоход тохирохгүй болсон).
export function WordFoundToastStack({ toasts, onExpire }: StackProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || toasts.length === 0) return null;

  return createPortal(
    <>
      <style>{`
        @keyframes wordsearch-bubble-float {
          0%   { opacity: 0; transform: translateY(18px) scale(0.7); }
          14%  { opacity: 1; transform: translateY(-4px) scale(1.08); }
          24%  { transform: translateY(0) scale(1); }
          72%  { opacity: 1; transform: translateY(-24px) scale(1); }
          100% { opacity: 0; transform: translateY(-46px) scale(0.85); }
        }
        .wordsearch-bubble {
          animation: wordsearch-bubble-float ${BUBBLE_DURATION_MS}ms ease-out forwards;
        }
      `}</style>
      <div className="pointer-events-none fixed top-20 right-4 z-[100] flex flex-col items-end gap-3">
        {toasts.map((t) => <Toast key={t.id} item={t} onExpire={onExpire} />)}
      </div>
    </>,
    document.body,
  );
}
