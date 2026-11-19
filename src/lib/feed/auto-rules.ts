// FEED-005: «албан тушаал дэвшил» авто пост зөвхөн албан тушаал БОДИТООР өөрчлөгдсөн үед.
// Анхны томилгоо (шинэ ажилтан — «Хамт олонд нэгдлээ» пост гардаг), хавсран/нэмэлт томилгоо
// (өмнөх нь хаагдаагүй), удаан завсартай дахин ажилд орох нь дэвшил биш.

export interface AppointmentFacts {
  positionId: string | null;
  appointedDate: string; // yyyy-MM-dd
}
export interface PreviousAppointment {
  positionId: string | null;
  endDate: string | null; // yyyy-MM-dd
}

const MAX_GAP_DAYS = 31;

export function isPositionChange(current: AppointmentFacts, previous: PreviousAppointment | null): boolean {
  if (!previous || !current.positionId) return false;
  if (previous.positionId === current.positionId) return false;
  if (!previous.endDate) return false;
  const gap = (Date.parse(current.appointedDate) - Date.parse(previous.endDate)) / 86_400_000;
  return gap <= MAX_GAP_DAYS;
}
