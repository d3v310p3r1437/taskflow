export const AUDIT_LABELS: Record<string, string> = {
  // Auth
  "auth.login":                    "Нэвтэрсэн",
  "auth.logout":                   "Гарсан",
  "auth.login_failed":             "Нэвтрэлт амжилтгүй",
  "auth.locked":                   "Бүртгэл түгжигдсэн",
  "auth.unlocked":                 "Түгжээ тайлсан",

  // Employee / HR
  "employee.created":              "Ажилтан бүртгэсэн",
  "employee.updated":              "Ажилтан зассан",
  "employee.activated":            "Ажилтан идэвхжүүлсэн",
  "employee.deactivated":          "Ажилтан идэвхгүй болгосон",

  // Change requests
  "change_request.submitted":      "Өөрчлөлтийн хүсэлт илгээсэн",
  "change_request.approved":       "Өөрчлөлтийн хүсэлт зөвшөөрсөн",
  "change_request.rejected":       "Өөрчлөлтийн хүсэлт татгалзсан",

  // Service requests
  "service_request.created":       "Үйлчилгээний хүсэлт илгээсэн",
  "service_request.accepted":      "Үйлчилгээний хүсэлт хүлээн авсан",
  "service_request.completed":     "Үйлчилгээний хүсэлт гүйцэтгэсэн",
  "service_request.rejected":      "Үйлчилгээний хүсэлт татгалзсан",
  "service_request.reassigned":    "Үйлчилгээний хүсэлтийн хүлээн авагч сольсон",

  // Children
  "child.created":                 "Хүүхдийн бүртгэл нэмсэн",
  "child.updated":                 "Хүүхдийн бүртгэл зассан",
  "child.deleted":                 "Хүүхдийн бүртгэл устгасан",

  // Leave / Annual leave
  "leave.requested":               "Амралтын хүсэлт гаргасан",
  "leave.approved":                "Амралт зөвшөөрсөн",
  "leave.rejected":                "Амралт татгалзсан",
  "leave.granted":                 "Амралт олгосон",
  "leave.cancelled":               "Амралт цуцалсан",
  "leave.cancelled_by_hr":         "HR амралт цуцалсан",

  // Tasks
  "task.created":                  "Даалгавар үүсгэсэн",
  "task.started":                  "Даалгавар эхэлсэн",
  "task.reopened":                 "Даалгавар дахин нээсэн",
  "task.submitted":                "Даалгавар гүйцэтгэсэн",
  "task.returned":                 "Даалгавар буцаасан",
  "task.closed":                   "Даалгавар хаасан",
  "task.cancelled":                "Даалгавар цуцалсан",
  "task.extension_requested":      "Хугацаа сунгах хүсэлт гаргасан",
  "task.extension_approved":       "Хугацаа сунгалт зөвшөөрсөн",
  "task.extension_rejected":       "Хугацаа сунгалт татгалзсан",

  // Meetings
  "meeting.created":               "Хурал үүсгэсэн",
  "meeting.updated":               "Хурал зассан",
  "meeting.deleted":               "Хурал устгасан",
  "meeting.assignment_added":      "Хурлын үүрэг хуваарилсан",
  "meeting.assignment_deleted":    "Хурлын үүрэг устгасан",
  "meeting.target_evaluated":      "Хурлын гүйцэтгэл үнэлсэн",

  // Announcements
  "announcement.created":          "Зарлал нийтэлсэн",
  "announcement.updated":          "Зарлал зассан",
  "announcement.archived":         "Зарлал архивласан",

  // Roles & Permissions
  "role.created":                  "Дүр үүсгэсэн",
  "role.updated":                  "Дүр зассан",
  "role.deleted":                  "Дүр устгасан",
  "permission.role_updated":       "Дүрийн эрх шинэчилсэн",
  "permission.granted":            "Эрх олгосон",
  "permission.revoked":            "Эрх хасасан",

  // Org structure
  "org_unit.deleted":              "Нэгж устгасан",

  // Evaluations
  "evaluation.initiated":          "Үнэлгээ эхлүүлсэн",
  "evaluation.self_evaluated":     "Өөрийн үнэлгээ өгсөн",
  "evaluation.finalized":          "Үнэлгээ эцэслэсэн",
  "evaluation.reopened":           "Үнэлгээ дахин нээсэн",
  "evaluation.cancelled":          "Үнэлгээ цуцалсан",

  // Files
  "file.uploaded":                 "Файл хавсаргасан",
  "file.deleted":                  "Файл устгасан",

  // Vision / Safety briefing
  "vision.updated":                "Алсын харааны тохиргоо шинэчилсэн",
  "safety_briefing.updated":       "ХАБЭА заавар шинэчилсэн",

  // Work schedule
  "schedule.shift_type_created":      "Цагийн ээлжийн төрөл үүсгэсэн",
  "schedule.shift_type_updated":      "Цагийн ээлжийн төрөл зассан",
  "schedule.shift_type_activated":    "Цагийн ээлжийн төрөл идэвхжүүлсэн",
  "schedule.shift_type_deactivated":  "Цагийн ээлжийн төрөл идэвхгүй болгосон",
  "schedule.position_shift_assigned": "Албан тушаалд ээлж оноосон",
  "schedule.position_shift_cleared":  "Албан тушаалын ээлж цэвэрлэсэн",
  "schedule.employee_shift_set":      "Ажилтны ээлж тохируулсан",
  "schedule.bulk_entries_set":        "Сарын хуваарь нэгэн зэрэг бүртгэсэн",

  // Crossword (Үгийн сүлжээ)
  "crossword_question.created":    "Үгийн сүлжээний асуулт үүсгэсэн",
  "crossword_question.updated":    "Үгийн сүлжээний асуулт зассан",
  "crossword_question.toggled":    "Үгийн сүлжээний асуултын төлөв өөрчилсөн",
  "crossword_question.deleted":    "Үгийн сүлжээний асуулт устгасан",
  "crossword_question.imported":   "Үгийн сүлжээний асуулт Excel-ээс импортолсон",
};

export function getAuditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action;
}

export const TARGET_TYPE_LABELS: Record<string, string> = {
  employee:          "Ажилтан",
  employee_profile:  "Ажилтан",
  user:              "Хэрэглэгч",
  task:              "Даалгавар",
  meeting:           "Хурал",
  meeting_assignment:"Хурлын үүрэг",
  announcement:      "Зарлал",
  leave_request:     "Амралтын хүсэлт",
  role:              "Дүр",
  permission:        "Эрх",
  evaluation:        "Үнэлгээ",
  file:              "Файл",
  vision:            "Алсын харааны тохиргоо",
  safety_briefing:   "ХАБЭА заавар",
  shift_type:        "Цагийн ээлж",
  position:          "Албан тушаал",
  monthly_schedule:  "Сарын хуваарь",
  work_schedule:     "Цагийн хуваарь",
  change_request:    "Өөрчлөлтийн хүсэлт",
  employee_child:    "Хүүхдийн бүртгэл",
  child:             "Хүүхдийн бүртгэл",
  auth:              "Нэвтрэлт",
  crossword_question:"Үгийн сүлжээний асуулт",
};

export function getTargetTypeLabel(targetType: string | null): string {
  if (!targetType) return "—";
  return TARGET_TYPE_LABELS[targetType] ?? targetType;
}
