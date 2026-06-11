"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Search, X, CheckSquare, Square } from "lucide-react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { createTasksSchema } from "@/lib/validators/tasks";
import { createTasks } from "@/server/actions/tasks";
import { TASK_PRIORITY, TASK_PRIORITY_LABELS } from "@/db/schema/tasks";
import type { AssignableUser } from "@/server/actions/tasks";
import type { Resolver } from "react-hook-form";

type FormValues = z.output<typeof createTasksSchema>;

interface NewTaskFormProps {
  assignableUsers: AssignableUser[];
  hasNoUnit: boolean;
}

export function NewTaskForm({ assignableUsers, hasNoUnit }: NewTaskFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const form = useForm<FormValues>({
    resolver: zodResolver(createTasksSchema) as Resolver<FormValues>,
    defaultValues: {
      title:         "",
      description:   "",
      dueDate:       "",
      priority:      "normal",
      assigneeIds:   [],
      attachmentUrl: "",
    },
  });

  const { register, handleSubmit, setValue, formState: { errors } } = form;

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return assignableUsers;
    const q = search.toLowerCase();
    return assignableUsers.filter(
      (u) =>
        u.lastName.toLowerCase().includes(q) ||
        u.firstName.toLowerCase().includes(q) ||
        (u.unitName ?? "").toLowerCase().includes(q)
    );
  }, [assignableUsers, search]);

  function toggleUser(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setValue("assigneeIds", [...next], { shouldValidate: true });
      return next;
    });
  }

  function selectAll() {
    const ids = filteredUsers.map((u) => u.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      setValue("assigneeIds", [...next], { shouldValidate: true });
      return next;
    });
  }

  function clearAll() {
    setSelectedIds(new Set());
    setValue("assigneeIds", [], { shouldValidate: true });
  }

  function onSubmit(data: FormValues) {
    setServerError(null);
    startTransition(async () => {
      const result = await createTasks(data);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, msg] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof FormValues, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/tasks/assigned");
      router.refresh();
    });
  }

  if (hasNoUnit) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-muted-foreground">
          Танд нэгж тодорхойлогдоогүй тул даалгавар өгөх боломжгүй байна.
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Системийн администратороор хандан нэгжийн хуваарилалтаа тодруулна уу.
        </p>
      </div>
    );
  }

  return (
    <FormProvider {...form}>
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {serverError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-400">
          {serverError}
        </div>
      )}

      {/* Гарчиг */}
      <FormField name="title" label="Гарчиг" required>
        <input
          {...register("title")}
          className={inputClass}
          placeholder="Даалгаврын гарчиг"
        />
      </FormField>

      {/* Тайлбар */}
      <FormField name="description" label="Тайлбар">
        <textarea
          {...register("description")}
          rows={3}
          className={inputClass}
          placeholder="Даалгаврын дэлгэрэнгүй тайлбар (заавал биш)"
        />
      </FormField>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {/* Хугацаа */}
        <FormField name="dueDate" label="Хугацаа">
          <input
            type="datetime-local"
            {...register("dueDate")}
            className={inputClass}
          />
        </FormField>

        {/* Зэрэг */}
        <FormField name="priority" label="Зэрэг" required>
          <select
            {...register("priority")}
            className={inputClass}
          >
            {TASK_PRIORITY.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      {/* Хавсралт URL */}
      <FormField name="attachmentUrl" label="Хавсралтын холбоос">
        <input
          {...register("attachmentUrl")}
          className={inputClass}
          placeholder="https://..."
          type="url"
        />
      </FormField>

      {/* Авагчид */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-foreground">
            Авагчид <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              {selectedIds.size} сонгосон
            </span>
            <button type="button" onClick={selectAll} className="text-primary hover:underline">
              Бүгдийг сонгох
            </button>
            {selectedIds.size > 0 && (
              <button type="button" onClick={clearAll} className="text-muted-foreground hover:text-foreground hover:underline">
                Цэвэрлэх
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Хайх..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* User list */}
        <div className="max-h-64 overflow-y-auto rounded-lg border border-border bg-background">
          {filteredUsers.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              {assignableUsers.length === 0
                ? "Хамрах хүрээнд хэрэглэгч олдсонгүй."
                : "Хайлтад тохирох хэрэглэгч олдсонгүй."}
            </div>
          ) : (
            filteredUsers.map((user) => {
              const checked = selectedIds.has(user.id);
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => toggleUser(user.id)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50 transition-colors"
                >
                  <span className={checked ? "text-primary" : "text-muted-foreground"}>
                    {checked ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">
                      {user.lastName} {user.firstName}
                    </p>
                    {(user.unitName || user.positionName) && (
                      <p className="text-xs text-muted-foreground truncate">
                        {[user.unitName, user.positionName].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
        {errors.assigneeIds && (
          <p className="text-xs text-red-500">{errors.assigneeIds.message}</p>
        )}
      </div>

      <FormActions
        submitLabel="Даалгавар өгөх"
        onCancel={() => router.push("/tasks/assigned")}
        isLoading={isPending}
      />
    </form>
    </FormProvider>
  );
}
