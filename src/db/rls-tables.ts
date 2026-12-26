/**
 * Single list of the tables under Postgres RLS (D-24 / D-39 / D-44), shared by
 * `tests/unit/rls-access.test.ts` (static: queried only via withOrg / dbSystem) and
 * `tests/integration/rls-db.test.ts` (DB: RLS enabled + forced, policies isolate orgs).
 *
 * `ts` = the Drizzle table export, `sql` = the table name. `enforced` = the DB policy is live
 * (SQL applied); a table may be listed (static check on) before its SQL is applied.
 */
export type RlsTable = {
  ts: string;
  sql: string;
  stage: 1 | 2 | 3;
  /** Stage 3 (RM-07 / D-52): protected through the routed `db` (app.org_id per connection), not `withOrg`. */
  routed?: boolean;
  /** "org" = organization_id column; "via-users" = isolated through users (user_roles);
   *  "via-parent" = no organization_id — visible when the `parent` row (itself under RLS) is;
   *  "own-org" = organizations (the caller's own row); "via-role" = role_permissions (readable with
   *  the role — system roles included — writable only for the org's own roles). */
  kind: "org" | "roles" | "via-users" | "via-parent" | "own-org" | "via-role";
  /** For kind "via-parent": the parent table (with organization_id) and the child's FK column. */
  parent?: { table: string; fk: string };
  enforced: boolean;
};

const stage1: RlsTable[] = [
  { ts: "userRoles", sql: "user_roles", stage: 1, kind: "via-users", enforced: true },
  { ts: "roles", sql: "roles", stage: 1, kind: "roles", enforced: true },
  { ts: "notifications", sql: "notifications", stage: 1, kind: "org", enforced: true },
  { ts: "auditLogs", sql: "audit_logs", stage: 1, kind: "org", enforced: true },
  { ts: "chatMessages", sql: "chat_messages", stage: 1, kind: "org", enforced: true },
  { ts: "letters", sql: "letters", stage: 1, kind: "org", enforced: true },
  { ts: "annualLeaveRequests", sql: "annual_leave_requests", stage: 1, kind: "org", enforced: true },
];

/** Stage 2 (8b, D-44 (б)): HR tables — phase8b-rls.sql. */
const stage2: RlsTable[] = (
  [
    ["employeeProfiles", "employee_profiles"],
    ["employeeEducation", "employee_education"],
    ["employeeTrainings", "employee_trainings"],
    ["employeeCompetencies", "employee_competencies"],
    ["employeeLanguages", "employee_languages"],
    ["employmentHistory", "employment_history"],
    ["employeeAppointments", "employee_appointments"],
    ["employeeLeaves", "employee_leaves"],
    ["employeeFamily", "employee_family"],
    ["employeeMilitary", "employee_military"],
    ["employeeAwards", "employee_awards"],
    ["employeeLegalRecords", "employee_legal_records"],
    ["employeeWorks", "employee_works"],
    ["employeeChildren", "employee_children"],
    ["employeeChangeRequests", "employee_change_requests"],
    ["employeeDisabilityRecords", "employee_disability_records"],
  ] as const
).map(([ts, sql]) => ({ ts, sql, stage: 2 as const, kind: "org" as const, enforced: true }));

/** 8b.4 (D-46): the uploads registry is born under RLS (phase8b-uploads.sql). */
const uploadsTable: RlsTable = { ts: "uploads", sql: "uploads", stage: 2, kind: "org", enforced: true };

/** Stage 3 batch 1 (RM-07 / D-52): migrations/rm07-batch1-rls.sql — queried via the routed `db`. */
const stage3: RlsTable[] = (
  [
    ["unitTypes", "unit_types"], ["orgUnits", "org_units"], ["positions", "positions"],
    ["tasks", "tasks"], ["taskExtensionRequests", "task_extension_requests"],
    ["meetings", "meetings"], ["meetingAssignments", "meeting_assignments"], ["meetingAssignmentTargets", "meeting_assignment_targets"],
    ["shiftTypes", "shift_types"], ["positionShiftTypes", "position_shift_types"],
    ["positionAllowedShiftTypes", "position_allowed_shift_types"], ["employeeShiftSettings", "employee_shift_settings"],
    ["monthlySchedules", "monthly_schedules"], ["scheduleEntries", "schedule_entries"],
    ["announcements", "announcements"], ["publicHolidays", "public_holidays"],
  ] as const
).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** Stage 3 batch 2 (RM-07 / D-52): migrations/rm07-batch2-rls.sql — engagement modules (quiz, live quiz,
 *  crossword, wordsearch, survey, OKR, KPI, performance/360 reviews, badges, feed, file repository). */
const stage3batch2: RlsTable[] = (
  [
    ["quizCategories", "quiz_categories"], ["quizQuestions", "quiz_questions"], ["quizAnswers", "quiz_answers"],
    ["quizzes", "quizzes"], ["quizComposition", "quiz_composition"], ["quizTargets", "quiz_targets"],
    ["quizAttempts", "quiz_attempts"], ["quizAttemptQuestions", "quiz_attempt_questions"],
    ["liveSessions", "live_sessions"], ["liveSessionQuestions", "live_session_questions"],
    ["liveParticipants", "live_participants"], ["liveAnswers", "live_answers"],
    ["crosswordQuestions", "crossword_questions"], ["crosswords", "crosswords"], ["crosswordTargets", "crossword_targets"],
    ["crosswordParticipants", "crossword_participants"], ["crosswordPlacements", "crossword_placements"],
    ["crosswordAttempts", "crossword_attempts"], ["crosswordAnswers", "crossword_answers"],
    ["wordsearchWords", "wordsearch_words"], ["wordsearchPuzzles", "wordsearch_puzzles"],
    ["wordsearchPlacements", "wordsearch_placements"], ["wordsearchTargets", "wordsearch_targets"],
    ["wordsearchParticipants", "wordsearch_participants"], ["wordsearchAttempts", "wordsearch_attempts"],
    ["wordsearchFoundWords", "wordsearch_found_words"],
    ["surveys", "surveys"], ["surveyQuestions", "survey_questions"], ["surveyQuestionOptions", "survey_question_options"],
    ["surveyTargets", "survey_targets"], ["surveyResponses", "survey_responses"], ["surveyAnswers", "survey_answers"],
    ["okrCycles", "okr_cycles"], ["okrObjectives", "okr_objectives"], ["okrKeyResults", "okr_key_results"],
    ["okrCheckins", "okr_checkins"],
    ["kpiDefinitions", "kpi_definitions"], ["kpiValues", "kpi_values"],
    ["performanceEvaluations", "performance_evaluations"],
    ["reviewCompetencies", "review_competencies"], ["reviewCycles", "review_cycles"], ["reviewSubjects", "review_subjects"],
    ["reviewAssignments", "review_assignments"], ["reviewAnswers", "review_answers"], ["reviewComments", "review_comments"],
    ["badgeDefinitions", "badge_definitions"], ["badgeTiers", "badge_tiers"], ["employeeBadges", "employee_badges"],
    ["badgeHistory", "badge_history"], ["userBadgeSettings", "user_badge_settings"],
    ["feedPosts", "feed_posts"], ["feedPostMedia", "feed_post_media"], ["feedReactions", "feed_reactions"],
    ["feedComments", "feed_comments"], ["kudosRecipients", "kudos_recipients"], ["feedPolls", "feed_polls"],
    ["feedPollOptions", "feed_poll_options"], ["feedPollVotes", "feed_poll_votes"],
    ["folders", "folders"], ["folderShares", "folder_shares"], ["repositoryFiles", "repository_files"],
  ] as const
).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** Stage 3 batch 3a (RM-07 / D-52): migrations/rm07-batch3a-rls.sql — chat, letter children, service requests,
 *  daily briefing, org values, leave rules (organization_id) + child tables isolated through their parent. */
const stage3batch3a: RlsTable[] = [
  ...(
    [
      ["conversations", "conversations"], ["messageAttachments", "message_attachments"], ["messageReactions", "message_reactions"],
      ["letterRecipients", "letter_recipients"], ["letterAttachments", "letter_attachments"], ["letterReplies", "letter_replies"],
      ["serviceRequests", "service_requests"], ["serviceRequestAttachments", "service_request_attachments"],
      ["orgVision", "org_vision"], ["safetyBriefings", "safety_briefings"], ["briefingAcknowledgments", "briefing_acknowledgments"],
      ["orgValues", "org_values"], ["leaveOverlapRules", "leave_overlap_rules"], ["leaveConflictPairs", "leave_conflict_pairs"],
    ] as const
  ).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true })),
  ...(
    [
      ["conversationMembers", "conversation_members", "conversations", "conversation_id"],
      ["announcementTargets", "announcement_targets", "announcements", "announcement_id"],
      ["announcementReads", "announcement_reads", "announcements", "announcement_id"],
      ["announcementReactions", "announcement_reactions", "announcements", "announcement_id"],
      ["taskActions", "task_actions", "tasks", "task_id"],
      ["userOrgUnits", "user_org_units", "org_units", "org_unit_id"],
    ] as const
  ).map(([ts, sql, table, fk]) => ({
    ts, sql, stage: 3 as const, kind: "via-parent" as const, parent: { table, fk }, enforced: true, routed: true,
  })),
];

/** Stage 3 batch 3b (RM-07 / D-52): migrations/rm07-batch3b-rls.sql — identity tables. Better-Auth and
 *  the sign-in hooks run on the owner pool (dbSystem); permissions / verifications stay without RLS. */
const stage3batch3b: RlsTable[] = [
  { ts: "users", sql: "users", stage: 3, kind: "org", enforced: true, routed: true },
  { ts: "organizations", sql: "organizations", stage: 3, kind: "own-org", enforced: true, routed: true },
  { ts: "sessions", sql: "sessions", stage: 3, kind: "via-parent", parent: { table: "users", fk: "user_id" }, enforced: true, routed: true },
  { ts: "accounts", sql: "accounts", stage: 3, kind: "via-parent", parent: { table: "users", fk: "user_id" }, enforced: true, routed: true },
  { ts: "rolePermissions", sql: "role_permissions", stage: 3, kind: "via-role", enforced: true, routed: true },
];

/** RM-04: dated substitutes — migrations/rm04-delegations.sql. */
const rm04: RlsTable[] = [
  { ts: "userDelegations", sql: "user_delegations", stage: 3, kind: "org", enforced: true, routed: true },
];

/** RM-10: word search word collection — migrations/rm10-wordsearch-collect.sql. */
const rm10: RlsTable[] = [
  { ts: "wordsearchSubmissions", sql: "wordsearch_submissions", stage: 3, kind: "org", enforced: true, routed: true },
];

/** RM-01a: plans / plan items / collaborators / fulfillments — migrations/rm01a-plans.sql. */
const rm01a: RlsTable[] = (
  [["plans", "plans"], ["planItems", "plan_items"], ["planItemCollaborators", "plan_item_collaborators"], ["fulfillments", "fulfillments"]] as const
).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** RM-01b: composite score weights + A–F grade scale — migrations/rm01b-evaluation-config.sql. */
const rm01b: RlsTable[] = (
  [["evaluationCriteria", "evaluation_criteria"], ["gradeScale", "grade_scale"]] as const
).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** RM-23: per-organization module switches — migrations/rm23-organization-modules.sql. */
const rm23: RlsTable[] = [
  { ts: "organizationModules", sql: "organization_modules", stage: 3 as const, kind: "org" as const, enforced: true, routed: true },
];

/** MP-01: attendance — migrations/mp01-attendance.sql. */
const mp01: RlsTable[] = [
  "attendanceSettings:attendance_settings", "attendancePunches:attendance_punches", "attendanceDeviceUsers:attendance_device_users",
  "attendanceImportBatches:attendance_import_batches", "attendanceCorrections:attendance_corrections",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** MP-17: business trips — migrations/mp17-trips.sql. */
const mp17: RlsTable[] = [
  "businessTrips:business_trips", "businessTripMembers:business_trip_members", "businessTripAttachments:business_trip_attachments",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** MP-18: policies — migrations/mp18-policies.sql. */
const mp18: RlsTable[] = [
  "policies:policies", "policyVersions:policy_versions", "policyTargets:policy_targets", "policyAcks:policy_acks",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** MP-19: petitions — migrations/mp19-petitions.sql. */
const mp19: RlsTable[] = [
  "petitionSettings:petition_settings", "petitionTopics:petition_topics", "petitions:petitions", "petitionEvents:petition_events", "petitionAttachments:petition_attachments",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** MP-22 (part A): safety reports and actions — migrations/mp22a-safety.sql. */
const mp22a: RlsTable[] = [
  "hseReports:hse_reports", "hseInjuries:hse_injuries", "hseActions:hse_actions", "hsePhotos:hse_photos", "hseEvents:hse_events",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** MP-22 (part B): check sheets and inspections — migrations/mp22b-inspections.sql. */
const mp22b: RlsTable[] = [
  "hseChecklists:hse_checklists", "hseChecklistItems:hse_checklist_items", "hseInspections:hse_inspections", "hseInspectionAnswers:hse_inspection_answers",
].map((s) => s.split(":") as [string, string]).map(([ts, sql]) => ({ ts, sql, stage: 3 as const, kind: "org" as const, enforced: true, routed: true }));

/** PWA stage 3: push messages — migrations/pwa-push.sql. Not routed: written by `notify`, also from timers, always through withOrg. */
const pwaPush: RlsTable[] = [
  { ts: "pushSubscriptions", sql: "push_subscriptions", stage: 3, kind: "org", enforced: true },
  { ts: "pushPreferences", sql: "push_preferences", stage: 3, kind: "org", enforced: true },
];

export const RLS_TABLES: readonly RlsTable[] = [
  ...stage1, ...stage2, uploadsTable, ...stage3, ...stage3batch2, ...stage3batch3a, ...stage3batch3b, ...rm04, ...rm10, ...rm01a, ...rm01b, ...rm23, ...mp01, ...mp17, ...mp18, ...mp19, ...mp22a, ...mp22b, ...pwaPush,
];

/**
 * 8b.3 (D-45): column grants of the app role on the Better-Auth tables
 * (migrations/phase8b-auth-grants.sql).
 */
export const AUTH_GRANTS = {
  enforced: true,
  /** columns the app role must NOT be able to read */
  secretColumns: [
    ["accounts", "password"], ["accounts", "access_token"], ["accounts", "refresh_token"], ["accounts", "id_token"],
    ["sessions", "token"],
    ["verifications", "value"], ["verifications", "identifier"],
  ] as const,
  /** privileges the app flows still need */
  required: [
    ["accounts", "INSERT"], ["sessions", "DELETE"],
  ] as const,
  requiredColumns: [
    ["accounts", "user_id", "SELECT"], ["accounts", "password", "UPDATE"], ["sessions", "user_id", "SELECT"], ["sessions", "id", "SELECT"],
  ] as const,
} as const;
