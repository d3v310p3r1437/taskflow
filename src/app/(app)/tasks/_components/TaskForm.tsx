"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { taskFormSchema, type TaskFormValues } from "@/lib/validators/tasks";
import { createTask, updateTask } from "@/server/actions/tasks";

interface UserOption      { id: string; name: string; avatarUrl: string | null; primaryOrgUnitId: string | null }
interface OrgUnitOption   { id: string; name: string }
interface PlanItemOption  { id: string; title: string; planTitle: string }
interface ParentTaskOption { id: string; title: string }

interface TaskData {
  id: string;
  title: string;
  description: string | null;
  assignedTo: string | null;
  orgUnitId: string | null;
  planItemId: string | null;
  parentTaskId: string | null;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  dueDate: string | null;
}

interface TaskFormProps {
  task?: TaskData;
  orgUsers: UserOption[];
  orgUnits: OrgUnitOption[];
  planItems: PlanItemOption[];
  parentTasks: ParentTaskOption[];
}

export function TaskForm({ task, orgUsers, orgUnits, planItems, parentTasks }: TaskFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const isLocked = task?.status === "done" || task?.status === "cancelled";

  const initialAssignedTo = task?.assignedTo ?? "";
  const initialOrgUnitId =
    orgUsers.find((u) => u.id === initialAssignedTo)?.primaryOrgUnitId ?? "";

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema) as Resolver<TaskFormValues>,
    defaultValues: {
      title:        task?.title ?? "",
      description:  task?.description ?? "",
      assignedTo:   initialAssignedTo,
      orgUnitId:    initialOrgUnitId,
      planItemId:   task?.planItemId ?? "",
      parentTaskId: task?.parentTaskId ?? "",
      priority:     task?.priority ?? "medium",
      status:       task?.status ?? "todo",
      dueDate:      task?.dueDate ?? "",
    },
  });

  const assignedTo = form.watch("assignedTo");

  useEffect(() => {
    const user = orgUsers.find((u) => u.id === assignedTo);
    form.setValue("orgUnitId", user?.primaryOrgUnitId ?? "");
  }, [assignedTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentOrgUnitId = form.watch("orgUnitId");
  const selectedUser = orgUsers.find((u) => u.id === assignedTo);
  const hasNoUnit = assignedTo && !currentOrgUnitId;

  function onSubmit(values: TaskFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("title",      values.title);
    if (values.description) fd.append("description", values.description);
    fd.append("assignedTo", values.assignedTo);
    if (values.orgUnitId)    fd.append("orgUnitId",    values.orgUnitId);
    if (values.planItemId)   fd.append("planItemId",   values.planItemId);
    if (values.parentTaskId) fd.append("parentTaskId", values.parentTaskId);
    fd.append("priority",   values.priority);
    fd.append("status",     values.status);
    if (values.dueDate)      fd.append("dueDate",      values.dueDate);

    startTransition(async () => {
      const result = task
        ? await updateTask(task.id, fd)
        : await createTask(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof TaskFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/tasks");
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-5">

        {/* Гарчиг */}
        <FormField name="title" label="Гарчиг" required>
          <input
            id="title"
            {...form.register("title")}
            placeholder="Даалгаврын гарчиг..."
            className={inputClass}
            disabled={isLocked}
          />
        </FormField>

        {/* Тайлбар */}
        <FormField name="description" label="Тайлбар">
          <textarea
            id="description"
            {...form.register("description")}
            placeholder="Даалгаврын дэлгэрэнгүй тайлбар..."
            rows={3}
            className={inputClass}
            disabled={isLocked}
          />
        </FormField>

        {/* Гүйцэтгэгч */}
        <FormField name="assignedTo" label="Гүйцэтгэгч" required>
          <select
            id="assignedTo"
            {...form.register("assignedTo")}
            className={inputClass}
            disabled={isLocked}
          >
            <option value="">— Хэрэглэгч сонгох —</option>
            {orgUsers.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </FormField>

        {/* Нэгж — автоматаар тодорхойлогдоно */}
        <FormField name="orgUnitId" label="Нэгж">
          <select
            id="orgUnitId"
            {...form.register("orgUnitId")}
            className={`${inputClass} cursor-not-allowed opacity-70`}
            disabled
          >
            <option value="">— —</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
          {hasNoUnit && (
            <p className="mt-1 text-xs text-muted-foreground">
              {selectedUser?.name ?? "Энэ хэрэглэгч"} нэгжид томилогдоогүй байна.
            </p>
          )}
          {!hasNoUnit && assignedTo && (
            <p className="mt-1 text-xs text-muted-foreground">
              Гүйцэтгэгчийн үндсэн нэгжээс автоматаар бөглөгдөнө.
            </p>
          )}
        </FormField>

        {/* Эрэмбэ + Статус */}
        <div className="grid grid-cols-2 gap-4">
          <FormField name="priority" label="Эрэмбэ" required>
            <select
              id="priority"
              {...form.register("priority")}
              className={inputClass}
              disabled={isLocked}
            >
              <option value="low">Бага</option>
              <option value="medium">Дунд</option>
              <option value="high">Өндөр</option>
              <option value="urgent">Яаралтай</option>
            </select>
          </FormField>

          <FormField name="status" label="Статус" required>
            <select
              id="status"
              {...form.register("status")}
              className={inputClass}
              disabled={isLocked}
            >
              <option value="todo">Хийгдээгүй</option>
              <option value="in_progress">Хийгдэж байна</option>
              <option value="review">Хянагдаж байна</option>
              <option value="done">Дууссан</option>
              <option value="cancelled">Цуцлагдсан</option>
            </select>
          </FormField>
        </div>

        {/* Эцсийн хугацаа */}
        <FormField name="dueDate" label="Эцсийн хугацаа">
          <input
            id="dueDate"
            type="date"
            {...form.register("dueDate")}
            min={!task ? new Date().toISOString().split('T')[0] : undefined}
            className={inputClass}
            disabled={isLocked}
          />
        </FormField>

        {/* Эцэг үүрэг */}
        {parentTasks.length > 0 && (
          <FormField name="parentTaskId" label="Эцэг үүрэг">
            <select
              id="parentTaskId"
              {...form.register("parentTaskId")}
              className={inputClass}
              disabled={isLocked}
            >
              <option value="">— Эцэг үүрэг сонгох (заавал биш) —</option>
              {parentTasks.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </FormField>
        )}

        {/* Холбоо зорилт */}
        <FormField name="planItemId" label="Холбогдох зорилт">
          <select
            id="planItemId"
            {...form.register("planItemId")}
            className={inputClass}
            disabled={isLocked}
          >
            <option value="">— Зорилт сонгох (заавал биш) —</option>
            {planItems.map((p) => (
              <option key={p.id} value={p.id}>
                {p.planTitle} › {p.title}
              </option>
            ))}
          </select>
        </FormField>

        {isLocked && (
          <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            Дууссан эсвэл цуцлагдсан даалгаврыг засах боломжгүй.
          </p>
        )}

        {serverError && !isLocked && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        {!isLocked && (
          <FormActions
            onCancel={() => router.push("/tasks")}
            submitLabel={task ? "Хадгалах" : "Нэмэх"}
            isLoading={isPending}
          />
        )}
      </form>
    </FormProvider>
  );
}
