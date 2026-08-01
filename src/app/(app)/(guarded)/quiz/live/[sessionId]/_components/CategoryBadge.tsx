// Асуултын ангилал — нейтраль (саарал) badge, difficulty-ийн улаан/шар/ногооноос ялгаатай.
// Урт нэр truncate + бүтэн нэрийг title-аар hover-д харуулна. Live quiz-ийн бараан дэвсгэрт тохирсон.
interface Props {
  categoryName: string | null | undefined;
  className?: string;
}

export function CategoryBadge({ categoryName, className }: Props) {
  if (!categoryName) return null;
  return (
    <span
      title={categoryName}
      className={[
        "inline-flex items-center rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5",
        "text-xs font-medium text-white/70 max-w-[10rem] truncate",
        className ?? "",
      ].join(" ")}
    >
      {categoryName}
    </span>
  );
}
