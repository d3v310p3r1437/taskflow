/** notify.ts-ийн actor шошго + өөртөө мэдэгдэл хаах дүрэм (ажиллагаа хэвээр). */
export function formatActorLabel(actor: { lastName: string; firstName: string | null } | undefined): string {
  return actor?.firstName ? `${actor.lastName.charAt(0)}.${actor.firstName}` : "Хэрэглэгч";
}

export function shouldSkipSelfNotify(userId: string, actorId: string): boolean {
  return userId === actorId;
}
