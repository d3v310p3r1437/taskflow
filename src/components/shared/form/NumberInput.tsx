"use client";

import { useLayoutEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { caretAfter, groupNumber, toRawNumber } from "@/lib/utils/number-input";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange" | "min" | "max" | "step"> & {
  /** Plain decimal string, e.g. "1500000.5" — what the Zod schema receives. */
  value: string | number;
  onValueChange: (raw: string) => void;
  negative?: boolean;
};

/** Amounts and quantities: shows 1,500,000 while typing, hands back "1500000". Ranges are checked by the form's schema. */
export function NumberInput({ value, onValueChange, negative, ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = groupNumber(String(value));

  // Re-grouping moves the caret to the end; put it back after the same digits
  useLayoutEffect(() => {
    if (caret.current === null || !ref.current) return;
    const pos = caretAfter(ref.current.value, caret.current);
    caret.current = null;
    if (document.activeElement === ref.current) ref.current.setSelectionRange(pos, pos);
  });

  return (
    <Input
      {...rest} ref={ref} type="text" inputMode="decimal" autoComplete="off" value={shown}
      onChange={(e) => {
        const before = e.target.value.slice(0, e.target.selectionStart ?? e.target.value.length);
        caret.current = before.replace(/[^\d.-]/g, "").length;
        onValueChange(toRawNumber(e.target.value, { negative }));
      }}
    />
  );
}
