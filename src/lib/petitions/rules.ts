/** MP-19 who sees and does what — pure, client-safe. The server re-checks it inside every transaction. */
import type { PetitionStatus } from "@/db/schema/petitions";
import { isOpen } from "./due-date";

export type PetitionFacts = { status: PetitionStatus; registeredBy: string; assigneeId: string | null; subjectUserId: string | null };
export type PetitionViewer = {
  userId: string;
  /** petition:manage */
  manage: boolean;
  /** petition:register (petition:manage includes it) */
  register: boolean;
  /** petition:manage:unit covers the petition's unit or its assignee. */
  inScope: boolean;
};

/** The unit manager's right never reaches a petition about themselves. */
const unitManages = (p: PetitionFacts, v: PetitionViewer) => v.inScope && p.subjectUserId !== v.userId;

/** Name, phone, address and scans: petition:manage, whoever registered it, whoever must answer it. */
export const canSeePersonal = (p: PetitionFacts, v: PetitionViewer) =>
  v.manage || (v.register && p.registeredBy === v.userId) || p.assigneeId === v.userId;

export const canView = (p: PetitionFacts, v: PetitionViewer) => canSeePersonal(p, v) || unitManages(p, v);

export type PetitionActions = {
  edit: boolean; assign: boolean; start: boolean; changeDue: boolean; answer: boolean; close: boolean; reopen: boolean; reject: boolean;
};

/** Nobody edits, answers or dismisses a petition about themselves, not even with petition:manage. */
export function petitionActions(p: PetitionFacts, v: PetitionViewer): PetitionActions {
  const open = isOpen(p.status), aboutMe = p.subjectUserId === v.userId, mine = p.assigneeId === v.userId;
  const handles = v.manage || unitManages(p, v);
  return {
    edit: !aboutMe && ((v.manage && open) || (p.status === "new" && v.register && p.registeredBy === v.userId)),
    assign: open && handles,
    start: p.status === "assigned" && mine,
    changeDue: open && v.manage,
    answer: !aboutMe && (p.status === "assigned" || p.status === "in_progress") && (mine || v.manage),
    close: !aboutMe && p.status === "answered" && handles,
    reopen: !aboutMe && p.status === "answered" && handles,
    reject: !aboutMe && open && v.manage,
  };
}

type Personal = { citizenName: string | null; citizenPhone: string | null; citizenAddress: string | null };
/** Blank the citizen's data for a viewer who may not see it. */
export function redactPersonal<T extends Personal>(row: T, visible: boolean): T {
  return visible ? row : { ...row, citizenName: null, citizenPhone: null, citizenAddress: null };
}

export const petitionNumber = (p: { seqYear: number; seqNo: number }) => `ӨГ-${p.seqYear}-${String(p.seqNo).padStart(4, "0")}`;
