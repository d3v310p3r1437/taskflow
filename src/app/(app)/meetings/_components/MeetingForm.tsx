"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { meetingFormSchema, type MeetingFormValues } from "@/lib/validators/meetings";
import { createMeeting, updateMeeting } from "@/server/actions/meetings";

interface MeetingData {
  id: string;
  title: string;
  meetingDate: string;
  meetingNo: string | null;
  note: string | null;
}

interface MeetingFormProps {
  meeting?: MeetingData;
}

export function MeetingForm({ meeting }: MeetingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<MeetingFormValues>({
    resolver: zodResolver(meetingFormSchema) as Resolver<MeetingFormValues>,
    defaultValues: {
      title:       meeting?.title ?? "",
      meetingDate: meeting?.meetingDate ?? new Date().toISOString().split('T')[0],
      meetingNo:   meeting?.meetingNo ?? "",
      note:        meeting?.note ?? "",
    },
  });

  function onSubmit(values: MeetingFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("title",       values.title);
    fd.append("meetingDate", values.meetingDate);
    if (values.meetingNo) fd.append("meetingNo", values.meetingNo as string);
    if (values.note)      fd.append("note",      values.note as string);

    startTransition(async () => {
      const result = meeting
        ? await updateMeeting(meeting.id, fd)
        : await createMeeting(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, msg] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof MeetingFormValues, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      if (meeting) {
        router.push(`/meetings/${meeting.id}`);
      } else {
        const id = (result as { ok: true; data: { id: string } }).data.id;
        router.push(`/meetings/${id}`);
      }
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-5">

        <FormField name="title" label="Хурлын гарчиг" required>
          <input
            id="title"
            {...form.register("title")}
            placeholder="Хурлын нэр эсвэл сэдэв..."
            className={inputClass}
          />
        </FormField>

        <div className="grid grid-cols-2 gap-4">
          <FormField name="meetingDate" label="Хурлын огноо" required>
            <input
              id="meetingDate"
              type="date"
              {...form.register("meetingDate")}
              className={inputClass}
            />
          </FormField>

          <FormField name="meetingNo" label="Хурлын дугаар">
            <input
              id="meetingNo"
              {...form.register("meetingNo")}
              placeholder="Жишээ: 2026/12"
              className={inputClass}
            />
          </FormField>
        </div>

        <FormField name="note" label="Тэмдэглэл">
          <textarea
            id="note"
            {...form.register("note")}
            placeholder="Хурлын товч агуулга, шийдвэр..."
            rows={4}
            className={inputClass}
          />
        </FormField>

        {serverError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/meetings")}
          submitLabel={meeting ? "Хадгалах" : "Хурал үүсгэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
