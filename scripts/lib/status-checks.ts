// 8.7d: status columns and their allowed values (= drizzle statusCheck() in the schema).
import { ANNUAL_LEAVE_STATUSES } from "../../src/db/schema/annual-leave";
import { CROSSWORD_STATUS, CROSSWORD_ATTEMPT_STATUS } from "../../src/db/schema/crossword";
import { MEETING_ASSIGNMENT_TARGET_STATUS } from "../../src/db/schema/meetings";
import { OKR_CYCLE_STATUS, OKR_OBJECTIVE_STATUS } from "../../src/db/schema/okr";
import { PERF_EVAL_STATUS } from "../../src/db/schema/performance-evaluations";
import { QUIZ_STATUS, QUIZ_ATTEMPT_STATUS, LIVE_SESSION_STATUS } from "../../src/db/schema/quiz";
import { REVIEW_CYCLE_STATUS } from "../../src/db/schema/review360";
import { SERVICE_REQUEST_STATUSES } from "../../src/db/schema/service-requests";
import { SURVEY_STATUS } from "../../src/db/schema/survey";
import { TASK_STATUS, EXTENSION_REQUEST_STATUS } from "../../src/db/schema/tasks";
import { WORDSEARCH_STATUS, WORDSEARCH_ATTEMPT_STATUS } from "../../src/db/schema/wordsearch";
import { SCHEDULE_STATUSES } from "../../src/lib/work-schedule/rules";

export const STATUS_CHECKS: [table: string, column: string, values: readonly string[]][] = [
  ["annual_leave_requests", "status", ANNUAL_LEAVE_STATUSES],
  ["crosswords", "status", CROSSWORD_STATUS],
  ["crossword_attempts", "status", CROSSWORD_ATTEMPT_STATUS],
  ["meeting_assignment_targets", "status", MEETING_ASSIGNMENT_TARGET_STATUS],
  ["okr_cycles", "status", OKR_CYCLE_STATUS],
  ["okr_objectives", "status", OKR_OBJECTIVE_STATUS],
  ["performance_evaluations", "status", PERF_EVAL_STATUS],
  ["quizzes", "status", QUIZ_STATUS],
  ["quiz_attempts", "status", QUIZ_ATTEMPT_STATUS],
  ["live_sessions", "status", LIVE_SESSION_STATUS],
  ["review_cycles", "status", REVIEW_CYCLE_STATUS],
  ["service_requests", "status", SERVICE_REQUEST_STATUSES],
  ["surveys", "status", SURVEY_STATUS],
  ["tasks", "status", TASK_STATUS],
  ["task_extension_requests", "status", EXTENSION_REQUEST_STATUS],
  ["wordsearch_puzzles", "status", WORDSEARCH_STATUS],
  ["wordsearch_attempts", "status", WORDSEARCH_ATTEMPT_STATUS],
  ["monthly_schedules", "status", SCHEDULE_STATUSES],
];
