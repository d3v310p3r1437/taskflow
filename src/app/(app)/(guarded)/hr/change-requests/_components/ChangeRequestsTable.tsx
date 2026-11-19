"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Loader2, X, AlertTriangle } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { approveChangeRequest, rejectChangeRequest } from "@/server/actions/employee-change-requests";
import type { ChangeRequestRow } from "@/server/actions/employee-change-requests";
import { StatusBadge } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";

// ── Field label maps per entity type ─────────────────────────

const ENTITY_LABELS: Record<string, string> = {
  profile:  "Холбоо / хаяг",
  language: "Хэл",
  family:   "Гэр бүл, садан",
  military: "Цэргийн алба",
  award:    "Шагнал",
  work:     "Бүтээл",
  children: "Хүүхдийн мэдээлэл",
};

const ACTION_LABELS: Record<string, string> = {
  add:    "Нэмэх",
  update: "Засах",
  delete: "Устгах",
};

const FIELD_LABELS: Record<string, Record<string, string>> = {
  profile: {
    phone2:                   "Нэмэлт утас",
    emergencyContactName:     "Яаралтай холбооны нэр",
    emergencyContactRelation: "Яаралтай холбооны хамаарал",
    emergencyContactPhone:    "Яаралтай холбооны утас",
    permanentAddress:         "Байнгын оршин суух хаяг",
    temporaryAddress:         "Одоогийн оршин суух хаяг",
  },
  language: {
    language:  "Хэл",
    listening: "Сонсох",
    speaking:  "Ярих",
    reading:   "Унших",
    writing:   "Бичих",
    examName:  "Шалгалтын нэр",
    examScore: "Оноо / Зэрэг",
    examDate:  "Шалгалтын огноо",
  },
  family: {
    category:     "Категори",
    relationType: "Хамаарал",
    name:         "Овог нэр",
    birthYear:    "Төрсөн он",
    birthPlace:   "Төрсөн газар",
    occupation:   "Мэргэжил / ажил",
  },
  military: {
    served:       "Алба хааж байсан",
    militaryIdNo: "Цэргийн дэвтрийн дугаар",
    serviceType:  "Албаны төрөл / тэмдэглэл",
  },
  award: {
    awardType:    "Шагналын төрөл",
    awardName:    "Шагналын нэр",
    orderNo:      "Тушаалын дугаар",
    awardedDate:  "Шагнасан огноо",
    awardFileUrl: "Баримт",
  },
  work: {
    workTitle:     "Гарчиг",
    workType:      "Төрөл",
    publishedDate: "Нийтэлсэн огноо",
    description:   "Тайлбар",
  },
  children: {
    lastName:       "Овог",
    firstName:      "Нэр",
    registrationNo: "Регистрийн дугаар",
    birthDate:      "Төрсөн огноо",
    gender:         "Хүйс",
  },
};

// Readable display values for enum-ish fields
const VALUE_LABELS: Record<string, Record<string, string>> = {
  served:      { true: "Тийм", false: "Үгүй" },
  category:    { ger_bul: "Гэр бүл", sadan: "Садан төрөл" },
  relationType: {
    exner: "Эхнэр", nohör: "Нөхөр", huuhed: "Хүүхэд",
    eceg: "Эцэг", eh: "Эх", ah: "Ах", eguuch: "Эгч",
    duu: "Дүү", avga: "Авга", nagats: "Нагац", busad: "Бусад",
  },
  awardType:   { tor: "Төрийн шагнал", salbur: "Салбарын шагнал", baiguullaga: "Байгууллагын шагнал" },
  workType:    { nom: "Ном", oguulel: "Өгүүлэл", sudalgaa: "Судалгаа", busad: "Бусад" },
  gender:      { male: "Эрэгтэй", female: "Эмэгтэй" },
  listening:   { beginner: "Анхан", intermediate: "Дунд", advanced: "Ахисан" },
  speaking:    { beginner: "Анхан", intermediate: "Дунд", advanced: "Ахисан" },
  reading:     { beginner: "Анхан", intermediate: "Дунд", advanced: "Ахисан" },
  writing:     { beginner: "Анхан", intermediate: "Дунд", advanced: "Ахисан" },
};

function fmtVal(key: string, v: string | null | undefined): string {
  if (!v?.trim()) return "—";
  return VALUE_LABELS[key]?.[v] ?? v.trim();
}

// ── Entity diff component ─────────────────────────────────────

function EntityDiff({
  entityType,
  action,
  payload,
  oldPayload,
}: {
  entityType: string;
  action:     string;
  payload:    Record<string, string | null>;
  oldPayload: Record<string, string | null>;
}) {
  const labels = FIELD_LABELS[entityType] ?? {};
  const keys   = Object.keys(labels);

  if (action === "delete") {
    // Show what will be deleted
    return (
      <div className="space-y-2">
        <p className="text-xs font-medium text-destructive mb-2">Устгагдах бичлэг:</p>
        {keys.filter(k => fmtVal(k, oldPayload[k]) !== "—").map(key => (
          <div key={key} className="text-sm">
            <p className="text-xs text-muted-foreground mb-0.5">{labels[key]}</p>
            <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive line-through">
              {fmtVal(key, oldPayload[key])}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (action === "add") {
    // Show new values
    const filledKeys = keys.filter(k => fmtVal(k, payload[k]) !== "—");
    if (filledKeys.length === 0) {
      return <p className="text-xs text-muted-foreground italic">Мэдээлэл байхгүй.</p>;
    }
    return (
      <div className="space-y-2">
        <p className="text-xs font-medium text-green-600 dark:text-green-400 mb-2">Нэмэгдэх бичлэг:</p>
        {filledKeys.map(key => (
          <div key={key} className="text-sm">
            <p className="text-xs text-muted-foreground mb-0.5">{labels[key]}</p>
            <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-400 font-medium">
              {fmtVal(key, payload[key])}
            </span>
          </div>
        ))}
      </div>
    );
  }

  // update — show only changed fields
  const changedKeys = keys.filter(k => {
    const o = fmtVal(k, oldPayload[k]);
    const n = fmtVal(k, payload[k]);
    return o !== n;
  });

  if (changedKeys.length === 0) {
    return <p className="text-xs text-muted-foreground italic">Өөрчлөлт байхгүй.</p>;
  }

  return (
    <div className="space-y-2">
      {changedKeys.map(key => (
        <div key={key} className="text-sm">
          <p className="text-xs text-muted-foreground mb-0.5">{labels[key]}</p>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive line-through">
              {fmtVal(key, oldPayload[key])}
            </span>
            <span className="text-muted-foreground text-xs">→</span>
            <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-400 font-medium">
              {fmtVal(key, payload[key])}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}


// ── Q-46(3): what changed on the record since the request was filed ─

function StaleNotice({ req }: { req: ChangeRequestRow }) {
  if (req.targetMissing) {
    return (
      <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>Хүсэлтэд хамаарах бичлэг устгагдсан байна. Батлах боломжгүй — татгалзана уу.</span>
      </div>
    );
  }
  if (req.staleKeys.length === 0) return null;
  const labels = FIELD_LABELS[req.entityType] ?? {};
  return (
    <div role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        Хүсэлт гаргаснаас хойш дараах мэдээлэл өөрчлөгдсөн байна
      </p>
      <dl className="mt-2 space-y-1.5">
        {req.staleKeys.map((k) => (
          <div key={k}>
            <dt className="text-amber-800/80 dark:text-amber-300/80">{labels[k] ?? k}</dt>
            <dd>
              Хүсэлт гаргах үед: <b>{fmtVal(k, req.oldPayload[k])}</b> · Одоо: <b>{fmtVal(k, req.current?.[k])}</b> · Хүссэн: <b>{fmtVal(k, req.payload[k])}</b>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2">Батлавал одоогийн утгыг хүссэн утгаар солино.</p>
    </div>
  );
}
// ── Review Dialog ──────────────────────────────────────────────

interface ReviewDialogProps {
  open:         boolean;
  onOpenChange: (v: boolean) => void;
  mode:         "approve" | "reject";
  requestId:    string;
  /** Q-46(3): fields changed since filing and the current values shown — approving needs an explicit acknowledgement */
  staleKeys:    string[];
  current:      Record<string, string | null> | null;
  onDone:       () => void;
}

function ReviewDialog({ open, onOpenChange, mode, requestId, staleKeys, current, onDone }: ReviewDialogProps) {
  const [note, setNote]           = useState("");
  const [ack, setAck]             = useState(false);
  const [isPending, startTransition] = useTransition();

  const isReject = mode === "reject";
  const needsAck = !isReject && staleKeys.length > 0;

  function reset() { setNote(""); setAck(false); }

  function handleConfirm() {
    if (isReject && !note.trim()) {
      toast.error("Татгалзах шалтгааныг оруулна уу.");
      return;
    }
    if (needsAck && !ack) {
      toast.error("Өөрчлөгдсөн мэдээллийг шалгасан гэдгээ баталгаажуулна уу.");
      return;
    }
    startTransition(async () => {
      const result = isReject
        ? await rejectChangeRequest(requestId, note)
        : await approveChangeRequest(
            requestId,
            note || undefined,
            ack ? Object.fromEntries(staleKeys.map((k) => [k, current?.[k] ?? null])) : {},
          );

      if (result.ok) {
        toast.success(isReject ? "Хүсэлт татгалзагдлаа." : "Хүсэлт батлагдлаа.");
        onOpenChange(false);
        reset();
        onDone();
      } else {
        toast.error(result.error);
        onDone(); // the record may have changed meanwhile — refresh the diff
      }
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => { if (!isPending) { onOpenChange(v); if (!v) reset(); } }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground">
            {isReject ? "Хүсэлт татгалзах" : "Хүсэлт батлах"}
          </Dialog.Title>
          <Dialog.Description className="mt-1.5 text-sm text-muted-foreground">
            {isReject
              ? "Татгалзах шалтгааныг заавал оруулна уу. Ажилтанд мэдэгдэл илгээгдэнэ."
              : "Батлахад мэдээлэл шууд шинэчлэгдэнэ. Тайлбар (заавал биш):"}
          </Dialog.Description>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder={isReject ? "Шалтгаан..." : "Тайлбар (заавал биш)..."}
            className="mt-4 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
          />

          {needsAck && (
            <label className="mt-3 flex items-start gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              />
              <span>Хүсэлт гаргаснаас хойш өөрчлөгдсөн мэдээллийг шалгасан, хүссэн утгаар солихыг зөвшөөрч байна.</span>
            </label>
          )}

          <div className="mt-5 flex justify-end gap-3">
            <Dialog.Close asChild>
              <button
                disabled={isPending}
                className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
              >
                Цуцлах
              </button>
            </Dialog.Close>
            <button
              onClick={handleConfirm}
              disabled={isPending || (needsAck && !ack)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors",
                isReject
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              )}
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isReject ? "Татгалзах" : "Батлах"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ── Main table ─────────────────────────────────────────────────

interface Props {
  requests: ChangeRequestRow[];
}

export function ChangeRequestsTable({ requests: initial }: Props) {
  const router = useRouter();
  const [dialogState, setDialogState] = useState<{
    open:      boolean;
    mode:      "approve" | "reject";
    requestId: string;
    staleKeys: string[];
    current:   Record<string, string | null> | null;
  }>({ open: false, mode: "approve", requestId: "", staleKeys: [], current: null });

  function openDialog(mode: "approve" | "reject", req: ChangeRequestRow) {
    setDialogState({ open: true, mode, requestId: req.id, staleKeys: req.staleKeys, current: req.current });
  }

  function onDone() {
    router.refresh();
  }

  if (initial.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-16 text-center">
        <CheckCircle2 className="h-10 w-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm font-medium text-foreground">Хүлээгдэж буй өөрчлөлт байхгүй байна</p>
        <p className="mt-1 text-xs text-muted-foreground">Ажилтнаас шинэ хүсэлт ирэхэд энд харагдана.</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {initial.map((req) => (
          <div
            key={req.id}
            className="rounded-xl border border-border bg-card p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">{req.employeeName}</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                    {ENTITY_LABELS[req.entityType] ?? req.entityType}
                  </span>
                  <StatusBadge
                    variant={req.action === "add" ? "success" : req.action === "update" ? "info" : "danger"}
                    label={ACTION_LABELS[req.action] ?? req.action}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Илгээсэн: {req.requestedByName} &middot;{" "}
                  {formatDateTime(req.createdAt)}
                </p>
              </div>
              {req.isOwn ? (
                <p className="max-w-56 text-xs text-muted-foreground">
                  Таны өөрийн хүсэлт тул өөр ХН-ийн ажилтан шийдвэрлэнэ.
                </p>
              ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => openDialog("reject", req)}
                  className="flex items-center gap-1.5 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Татгалзах
                </button>
                <button
                  onClick={() => openDialog("approve", req)}
                  disabled={req.targetMissing}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Батлах
                </button>
              </div>
              )}
            </div>

            <StaleNotice req={req} />

            <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
              <EntityDiff
                entityType={req.entityType}
                action={req.action}
                payload={req.payload}
                oldPayload={req.oldPayload}
              />
            </div>
          </div>
        ))}
      </div>

      <ReviewDialog
        open={dialogState.open}
        onOpenChange={(v) => setDialogState((s) => ({ ...s, open: v }))}
        mode={dialogState.mode}
        requestId={dialogState.requestId}
        staleKeys={dialogState.staleKeys}
        current={dialogState.current}
        onDone={onDone}
      />
    </>
  );
}
