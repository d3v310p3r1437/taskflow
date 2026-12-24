"use client";

import { CheckListPicker, type PickItem } from "@/components/shared/form/CheckListPicker";

export type Person = PickItem;

export function MemberPicker({ people, value, onChange, error }: {
  people: Person[]; value: string[]; onChange: (ids: string[]) => void; error?: string;
}) {
  return (
    <CheckListPicker id="trip-members" legend="Явах хүмүүс" required items={people} value={value} onChange={onChange} error={error}
      searchLabel="Ажилтны нэрээр хайх" emptyText="Ийм нэртэй ажилтан олдсонгүй" />
  );
}
