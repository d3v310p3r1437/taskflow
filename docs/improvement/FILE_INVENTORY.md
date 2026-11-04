# Эх кодын файлын жагсаалт (модулиар)

Нийт: **788** файл (git-д бүртгэлтэй; `.claude/`, `docs/`, зураг/фонт/dump хасав).

| Модуль | Файл |
|---|---|
| review360 | 20 |
| quiz | 78 |
| crossword | 40 |
| wordsearch | 47 |
| surveys | 22 |
| badges | 22 |
| okr | 16 |
| kpi | 14 |
| evaluations | 19 |
| meetings | 29 |
| tasks | 16 |
| leave | 34 |
| work-schedule | 22 |
| hr | 73 |
| announcements | 18 |
| chat | 22 |
| feed | 21 |
| files | 13 |
| letters | 12 |
| requests | 18 |
| briefings | 13 |
| org-values | 5 |
| audit | 9 |
| notifications | 7 |
| dashboard | 3 |
| auth-rbac | 26 |
| org-structure | 48 |
| platform | 121 |

## review360 (20)

- `src/app/(app)/(guarded)/evaluations/360/[id]/_components/ReviewCycleDetailClient.tsx`
- `src/app/(app)/(guarded)/evaluations/360/[id]/page.tsx`
- `src/app/(app)/(guarded)/evaluations/360/_components/ReviewCyclesClient.tsx`
- `src/app/(app)/(guarded)/evaluations/360/my/_components/MyReviewsClient.tsx`
- `src/app/(app)/(guarded)/evaluations/360/my/page.tsx`
- `src/app/(app)/(guarded)/evaluations/360/page.tsx`
- `src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/_components/ReviewGroupedBarChart.tsx`
- `src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/_components/ReviewResultClient.tsx`
- `src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/page.tsx`
- `src/app/(app)/(guarded)/evaluations/360/review/[assignmentId]/_components/ReviewFormClient.tsx`
- `src/app/(app)/(guarded)/evaluations/360/review/[assignmentId]/page.tsx`
- `src/app/(app)/(guarded)/settings/competencies/_components/CompetenciesClient.tsx`
- `src/app/(app)/(guarded)/settings/competencies/page.tsx`
- `src/db/schema/review360.ts`
- `src/lib/review/scope.ts`
- `src/lib/validators/review.ts`
- `src/server/actions/review-competencies.ts`
- `src/server/actions/review-cycles.ts`
- `src/server/actions/review-report.ts`
- `src/server/actions/review-take.ts`

## quiz (78)

- `scripts/cleanup-quiz-instances.ts`
- `src/app/(app)/(guarded)/quiz/[id]/take/_components/QuizTakeClient.tsx`
- `src/app/(app)/(guarded)/quiz/[id]/take/page.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyComplianceList.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyCrosswordList.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyLiveSessionList.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyPracticeList.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyQuizBoard.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyQuizList.tsx`
- `src/app/(app)/(guarded)/quiz/_components/MyWordSearchList.tsx`
- `src/app/(app)/(guarded)/quiz/attempts/[id]/_components/AttemptResultClient.tsx`
- `src/app/(app)/(guarded)/quiz/attempts/[id]/_components/CertificateButton.tsx`
- `src/app/(app)/(guarded)/quiz/attempts/[id]/page.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/CategoryManager.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/DeleteQuestionButton.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/ImportQuestionsDialog.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/QuestionFormDialog.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/QuizBankClient.tsx`
- `src/app/(app)/(guarded)/quiz/bank/_components/QuizImageUpload.tsx`
- `src/app/(app)/(guarded)/quiz/bank/loading.tsx`
- `src/app/(app)/(guarded)/quiz/bank/page.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/CategoryBadge.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/DifficultyBadge.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/FinishedView.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/LiveQuizClient.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/LobbyView.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionResultView.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionView.tsx`
- `src/app/(app)/(guarded)/quiz/live/[sessionId]/page.tsx`
- `src/app/(app)/(guarded)/quiz/manage/[id]/_components/QuizDetailClient.tsx`
- `src/app/(app)/(guarded)/quiz/manage/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/quiz/manage/[id]/page.tsx`
- `src/app/(app)/(guarded)/quiz/manage/_components/QuizManageClient.tsx`
- `src/app/(app)/(guarded)/quiz/manage/live/new/_components/LiveSessionForm.tsx`
- `src/app/(app)/(guarded)/quiz/manage/live/new/page.tsx`
- `src/app/(app)/(guarded)/quiz/manage/new/_components/CompositionBuilder.tsx`
- `src/app/(app)/(guarded)/quiz/manage/new/_components/QuizForm.tsx`
- `src/app/(app)/(guarded)/quiz/manage/new/page.tsx`
- `src/app/(app)/(guarded)/quiz/manage/page.tsx`
- `src/app/(app)/(guarded)/quiz/page.tsx`
- `src/app/(app)/(guarded)/quiz/practice/[id]/take/_components/PracticeTakeClient.tsx`
- `src/app/(app)/(guarded)/quiz/practice/[id]/take/page.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/LiveSessionDetailDialog.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizCategoryChart.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizCombinedTab.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizCrosswordTab.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizLiveSection.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizLiveTab.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizLiveTrendChart.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizMetricCards.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizModeTab.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizReportClient.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizResultChart.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizStandardSection.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizTrendChart.tsx`
- `src/app/(app)/(guarded)/quiz/report/_components/QuizWordSearchTab.tsx`
- `src/app/(app)/(guarded)/quiz/report/page.tsx`
- `src/app/api/quiz/[attemptId]/certificate/route.ts`
- `src/app/api/quiz/import-template/route.ts`
- `src/app/api/quiz/live/[sessionId]/stream/route.ts`
- `src/db/schema/quiz.ts`
- `src/lib/compliance-guard.ts`
- `src/lib/live-quiz-emitter.ts`
- `src/lib/live-quiz-queries.ts`
- `src/lib/live-quiz-tick.ts`
- `src/lib/quiz-taker-guard.ts`
- `src/lib/quiz/audience.ts`
- `src/lib/quiz/import-parse.ts`
- `src/lib/validators/quiz.ts`
- `src/server/actions/quiz-import.ts`
- `src/server/actions/quiz-live.ts`
- `src/server/actions/quiz-practice.ts`
- `src/server/actions/quiz-questions.ts`
- `src/server/actions/quiz-report.ts`
- `src/server/actions/quiz-take-server.ts`
- `src/server/actions/quiz-take.ts`
- `src/server/actions/quiz-upload.ts`
- `src/server/actions/quiz.ts`

## crossword (40)

- `scripts/cleanup-crossword-instances.ts`
- `src/app/(app)/(guarded)/crossword/[id]/play/_components/CrosswordPlayGrid.tsx`
- `src/app/(app)/(guarded)/crossword/[id]/play/page.tsx`
- `src/app/(app)/(guarded)/crossword/attempts/[id]/_components/CrosswordResultClient.tsx`
- `src/app/(app)/(guarded)/crossword/attempts/[id]/page.tsx`
- `src/app/(app)/(guarded)/crossword/bank/_components/CrosswordBankClient.tsx`
- `src/app/(app)/(guarded)/crossword/bank/_components/DeleteQuestionButton.tsx`
- `src/app/(app)/(guarded)/crossword/bank/_components/ImportQuestionsDialog.tsx`
- `src/app/(app)/(guarded)/crossword/bank/_components/QuestionFormDialog.tsx`
- `src/app/(app)/(guarded)/crossword/bank/page.tsx`
- `src/app/(app)/(guarded)/crossword/manage/[id]/_components/CrosswordDetailClient.tsx`
- `src/app/(app)/(guarded)/crossword/manage/[id]/_components/CrosswordPreview.tsx`
- `src/app/(app)/(guarded)/crossword/manage/[id]/page.tsx`
- `src/app/(app)/(guarded)/crossword/manage/_components/CrosswordManageClient.tsx`
- `src/app/(app)/(guarded)/crossword/manage/new/_components/CrosswordForm.tsx`
- `src/app/(app)/(guarded)/crossword/manage/new/page.tsx`
- `src/app/(app)/(guarded)/crossword/manage/page.tsx`
- `src/app/(app)/(guarded)/crossword/report/_components/CrosswordReportClient.tsx`
- `src/app/(app)/(guarded)/crossword/report/_components/CrosswordReportTables.tsx`
- `src/app/(app)/(guarded)/crossword/report/page.tsx`
- `src/app/api/crossword/import-template/route.ts`
- `src/db/schema/crossword.ts`
- `src/lib/crossword/audience.ts`
- `src/lib/crossword/generate.test.ts`
- `src/lib/crossword/generate.ts`
- `src/lib/crossword/grading.ts`
- `src/lib/crossword/import-parse.test.ts`
- `src/lib/crossword/import-parse.ts`
- `src/lib/crossword/leaderboard.ts`
- `src/lib/crossword/normalize.ts`
- `src/lib/crossword/phase.ts`
- `src/lib/crossword/scoring.test.ts`
- `src/lib/crossword/scoring.ts`
- `src/lib/crossword/status.ts`
- `src/lib/validators/crossword.ts`
- `src/server/actions/crossword-import.ts`
- `src/server/actions/crossword-play.ts`
- `src/server/actions/crossword-questions.ts`
- `src/server/actions/crossword-report.ts`
- `src/server/actions/crossword.ts`

## wordsearch (47)

- `scripts/cleanup-wordsearch-instances.ts`
- `src/app/(app)/(guarded)/wordsearch/[id]/play/_components/WordSearchLeaderboardPanel.tsx`
- `src/app/(app)/(guarded)/wordsearch/[id]/play/_components/WordSearchPlayGrid.tsx`
- `src/app/(app)/(guarded)/wordsearch/[id]/play/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/_components/WordFoundToast.tsx`
- `src/app/(app)/(guarded)/wordsearch/attempts/[id]/_components/WordSearchResultClient.tsx`
- `src/app/(app)/(guarded)/wordsearch/attempts/[id]/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/bank/_components/DeleteWordButton.tsx`
- `src/app/(app)/(guarded)/wordsearch/bank/_components/ImportWordsDialog.tsx`
- `src/app/(app)/(guarded)/wordsearch/bank/_components/WordFormDialog.tsx`
- `src/app/(app)/(guarded)/wordsearch/bank/_components/WordSearchBankClient.tsx`
- `src/app/(app)/(guarded)/wordsearch/bank/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/[id]/_components/PuzzleDetailClient.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/[id]/_components/WordSearchPreview.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/[id]/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/_components/WordSearchManageClient.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/new/_components/PuzzleForm.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/new/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/manage/page.tsx`
- `src/app/(app)/(guarded)/wordsearch/report/_components/WordSearchReportClient.tsx`
- `src/app/(app)/(guarded)/wordsearch/report/_components/WordSearchReportTables.tsx`
- `src/app/(app)/(guarded)/wordsearch/report/page.tsx`
- `src/app/api/wordsearch/[id]/stream/route.ts`
- `src/app/api/wordsearch/import-template/route.ts`
- `src/db/schema/wordsearch.ts`
- `src/lib/validators/wordsearch.ts`
- `src/lib/wordsearch/audience.ts`
- `src/lib/wordsearch/colors.ts`
- `src/lib/wordsearch/emitter.ts`
- `src/lib/wordsearch/generate.test.ts`
- `src/lib/wordsearch/generate.ts`
- `src/lib/wordsearch/grading.test.ts`
- `src/lib/wordsearch/grading.ts`
- `src/lib/wordsearch/import-parse.ts`
- `src/lib/wordsearch/leaderboard.ts`
- `src/lib/wordsearch/live-leaderboard.ts`
- `src/lib/wordsearch/normalize.ts`
- `src/lib/wordsearch/phase.ts`
- `src/lib/wordsearch/scoring.ts`
- `src/lib/wordsearch/status.ts`
- `src/lib/wordsearch/util.ts`
- `src/lib/wordsearch/word-progress.ts`
- `src/server/actions/wordsearch-import.ts`
- `src/server/actions/wordsearch-play.ts`
- `src/server/actions/wordsearch-report.ts`
- `src/server/actions/wordsearch-words.ts`
- `src/server/actions/wordsearch.ts`

## surveys (22)

- `src/app/(app)/(guarded)/surveys/[id]/respond/_components/SurveyRespondClient.tsx`
- `src/app/(app)/(guarded)/surveys/[id]/respond/page.tsx`
- `src/app/(app)/(guarded)/surveys/_components/MySurveyList.tsx`
- `src/app/(app)/(guarded)/surveys/manage/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/surveys/manage/[id]/page.tsx`
- `src/app/(app)/(guarded)/surveys/manage/[id]/report/_components/SurveyBarChart.tsx`
- `src/app/(app)/(guarded)/surveys/manage/[id]/report/_components/SurveyReportClient.tsx`
- `src/app/(app)/(guarded)/surveys/manage/[id]/report/page.tsx`
- `src/app/(app)/(guarded)/surveys/manage/_components/SurveyManageClient.tsx`
- `src/app/(app)/(guarded)/surveys/manage/new/_components/QuestionBuilder.tsx`
- `src/app/(app)/(guarded)/surveys/manage/new/_components/SurveyAudienceSelector.tsx`
- `src/app/(app)/(guarded)/surveys/manage/new/_components/SurveyForm.tsx`
- `src/app/(app)/(guarded)/surveys/manage/new/page.tsx`
- `src/app/(app)/(guarded)/surveys/manage/page.tsx`
- `src/app/(app)/(guarded)/surveys/page.tsx`
- `src/db/schema/survey.ts`
- `src/lib/survey/targeting.ts`
- `src/lib/validators/survey-response.ts`
- `src/lib/validators/survey.ts`
- `src/server/actions/survey-report.ts`
- `src/server/actions/survey-take.ts`
- `src/server/actions/survey.ts`

## badges (22)

- `scripts/backfill-badge-announced.ts`
- `scripts/backfill-badge-icons.ts`
- `scripts/notify-existing-badges.ts`
- `scripts/seed-badges.ts`
- `src/app/(app)/(guarded)/settings/badges/_components/BadgesClient.tsx`
- `src/app/(app)/(guarded)/settings/badges/_components/IconPicker.tsx`
- `src/app/(app)/(guarded)/settings/badges/page.tsx`
- `src/app/(app)/my-profile/_components/MyBadgesSection.tsx`
- `src/components/badges/BadgeMedal.tsx`
- `src/db/schema/badges.ts`
- `src/lib/badges/color.ts`
- `src/lib/badges/compute.ts`
- `src/lib/badges/featured.ts`
- `src/lib/badges/icons.ts`
- `src/lib/badges/metric-defs.ts`
- `src/lib/badges/metrics.ts`
- `src/lib/badges/progress.ts`
- `src/lib/badges/seed-data.ts`
- `src/lib/badges/seed.ts`
- `src/server/actions/badges-auto.ts`
- `src/server/actions/badges.ts`
- `src/server/actions/my-badges.ts`

## okr (16)

- `src/app/(app)/(guarded)/okr/_components/CycleSelect.tsx`
- `src/app/(app)/(guarded)/okr/_components/OkrCycleManager.tsx`
- `src/app/(app)/(guarded)/okr/_components/OkrDialogs.tsx`
- `src/app/(app)/(guarded)/okr/_components/OkrTreeView.tsx`
- `src/app/(app)/(guarded)/okr/_components/okr-ui.tsx`
- `src/app/(app)/(guarded)/okr/manage/page.tsx`
- `src/app/(app)/(guarded)/okr/my/page.tsx`
- `src/app/(app)/(guarded)/okr/page.tsx`
- `src/app/(app)/(guarded)/okr/report/_components/OkrReportClient.tsx`
- `src/app/(app)/(guarded)/okr/report/page.tsx`
- `src/db/schema/okr.ts`
- `src/lib/okr/auto-progress.ts`
- `src/lib/okr/eval-refs.ts`
- `src/lib/okr/progress.ts`
- `src/lib/validators/okr.ts`
- `src/server/actions/okr.ts`

## kpi (14)

- `src/app/(app)/(guarded)/kpi/_components/MyKpiClient.tsx`
- `src/app/(app)/(guarded)/kpi/_components/PeriodPicker.tsx`
- `src/app/(app)/(guarded)/kpi/_components/grade.ts`
- `src/app/(app)/(guarded)/kpi/manage/_components/KpiManageClient.tsx`
- `src/app/(app)/(guarded)/kpi/manage/page.tsx`
- `src/app/(app)/(guarded)/kpi/page.tsx`
- `src/app/(app)/(guarded)/kpi/report/_components/KpiReportClient.tsx`
- `src/app/(app)/(guarded)/kpi/report/page.tsx`
- `src/db/schema/kpi.ts`
- `src/lib/kpi/compute.ts`
- `src/lib/kpi/metric-defs.ts`
- `src/lib/kpi/metrics.ts`
- `src/lib/validators/kpi.ts`
- `src/server/actions/kpi.ts`

## evaluations (19)

- `src/app/(app)/(guarded)/evaluations/[id]/_components/EvaluationReferenceCards.tsx`
- `src/app/(app)/(guarded)/evaluations/[id]/_components/FinalEvaluationPanel.tsx`
- `src/app/(app)/(guarded)/evaluations/[id]/_components/SelfEvaluationPanel.tsx`
- `src/app/(app)/(guarded)/evaluations/[id]/page.tsx`
- `src/app/(app)/(guarded)/evaluations/_components/EmployeeCombobox.tsx`
- `src/app/(app)/(guarded)/evaluations/_components/InitiateEvaluationDialog.tsx`
- `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalMetricCards.tsx`
- `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalPerformerTable.tsx`
- `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalScoreDistChart.tsx`
- `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalTrendChart.tsx`
- `src/app/(app)/(guarded)/evaluations/dashboard/page.tsx`
- `src/app/(app)/(guarded)/evaluations/page.tsx`
- `src/app/(app)/(guarded)/my-evaluations/_components/MyEvalTrendChart.tsx`
- `src/app/(app)/(guarded)/my-evaluations/page.tsx`
- `src/db/schema/performance-evaluations.ts`
- `src/lib/utils/period.ts`
- `src/lib/validators/evaluation-config.ts`
- `src/lib/validators/performance-evaluations.ts`
- `src/server/actions/performance-evaluations.ts`

## meetings (29)

- `src/app/(app)/(guarded)/meetings/[id]/_components/AddAssignmentDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/AddTargetsDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/DelegateDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/DeleteAssignmentButton.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/DeleteMeetingButton.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/EditAssignmentDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/EditMeetingDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/EvaluateDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/FulfillmentDialog.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/_components/TargetRow.tsx`
- `src/app/(app)/(guarded)/meetings/[id]/page.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/MeetingDashFilters.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/MeetingMetricCards.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/MonthlyTrendChart.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/ScoreDistChart.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/StatusPieChart.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/_components/TopPerformersTable.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/loading.tsx`
- `src/app/(app)/(guarded)/meetings/dashboard/page.tsx`
- `src/app/(app)/(guarded)/meetings/new/_components/NewMeetingForm.tsx`
- `src/app/(app)/(guarded)/meetings/new/page.tsx`
- `src/app/(app)/(guarded)/meetings/page.tsx`
- `src/db/schema/meetings.ts`
- `src/lib/utils/meeting-utils.test.ts`
- `src/lib/utils/meeting-utils.ts`
- `src/lib/validators/assignments.ts`
- `src/lib/validators/meetings.ts`
- `src/server/actions/assignments.ts`
- `src/server/actions/meetings.ts`

## tasks (16)

- `src/app/(app)/(guarded)/tasks/[id]/_components/TaskActions.tsx`
- `src/app/(app)/(guarded)/tasks/[id]/page.tsx`
- `src/app/(app)/(guarded)/tasks/assigned/_components/AssignedTasksTabs.tsx`
- `src/app/(app)/(guarded)/tasks/assigned/_components/BatchList.tsx`
- `src/app/(app)/(guarded)/tasks/assigned/page.tsx`
- `src/app/(app)/(guarded)/tasks/my/_components/MyTasksTabs.tsx`
- `src/app/(app)/(guarded)/tasks/my/page.tsx`
- `src/app/(app)/(guarded)/tasks/new/_components/NewTaskForm.tsx`
- `src/app/(app)/(guarded)/tasks/new/page.tsx`
- `src/app/(app)/(guarded)/tasks/unit/_components/UnitTaskStats.tsx`
- `src/app/(app)/(guarded)/tasks/unit/_components/UnitTasksTabs.tsx`
- `src/app/(app)/(guarded)/tasks/unit/page.tsx`
- `src/components/shared/OverdueModal.tsx`
- `src/db/schema/tasks.ts`
- `src/lib/validators/tasks.ts`
- `src/server/actions/tasks.ts`

## leave (34)

- `scripts/apply-leave-migration.mjs`
- `scripts/backfill-holidays.ts`
- `scripts/create-holidays-table.mjs`
- `src/app/(app)/(guarded)/leave/_components/ConflictWarning.tsx`
- `src/app/(app)/(guarded)/leave/_components/LeaveEntitlementCard.tsx`
- `src/app/(app)/(guarded)/leave/_components/LeavePageClient.tsx`
- `src/app/(app)/(guarded)/leave/_components/MyLeaveRequestsTable.tsx`
- `src/app/(app)/(guarded)/leave/_components/RequestLeaveDialog.tsx`
- `src/app/(app)/(guarded)/leave/balances/_components/GrantLeaveDialog.tsx`
- `src/app/(app)/(guarded)/leave/balances/_components/LeaveBalancesClient.tsx`
- `src/app/(app)/(guarded)/leave/balances/page.tsx`
- `src/app/(app)/(guarded)/leave/calendar/_components/LeaveCalendarClient.tsx`
- `src/app/(app)/(guarded)/leave/calendar/_components/LeaveTimeline.tsx`
- `src/app/(app)/(guarded)/leave/calendar/page.tsx`
- `src/app/(app)/(guarded)/leave/holidays/_components/HolidaysClient.tsx`
- `src/app/(app)/(guarded)/leave/holidays/page.tsx`
- `src/app/(app)/(guarded)/leave/page.tsx`
- `src/app/(app)/(guarded)/leave/requests/_components/LeaveRequestsTable.tsx`
- `src/app/(app)/(guarded)/leave/requests/page.tsx`
- `src/app/(app)/(guarded)/leave/rules/_components/OverlapRulesClient.tsx`
- `src/app/(app)/(guarded)/leave/rules/page.tsx`
- `src/db/schema/annual-leave.ts`
- `src/lib/default-holidays.ts`
- `src/lib/leave-guard.ts`
- `src/lib/mn-holiday-data.ts`
- `src/lib/utils/leave-entitlement.test.ts`
- `src/lib/utils/leave-entitlement.ts`
- `src/lib/validators/annual-leave.ts`
- `src/lib/validators/leave-rules.ts`
- `src/lib/validators/public-holidays.ts`
- `src/server/actions/annual-leave.ts`
- `src/server/actions/leave-auto.ts`
- `src/server/actions/leave-rules.ts`
- `src/server/actions/public-holidays.ts`

## work-schedule (22)

- `src/app/(app)/(guarded)/my-schedule/_components/MyScheduleClient.tsx`
- `src/app/(app)/(guarded)/my-schedule/page.tsx`
- `src/app/(app)/(guarded)/work-schedule/_components/PositionShiftClient.tsx`
- `src/app/(app)/(guarded)/work-schedule/_components/ShiftTypeDialog.tsx`
- `src/app/(app)/(guarded)/work-schedule/_components/ShiftTypesClient.tsx`
- `src/app/(app)/(guarded)/work-schedule/monthly/_components/CellPopover.tsx`
- `src/app/(app)/(guarded)/work-schedule/monthly/_components/MonthlyScheduleClient.tsx`
- `src/app/(app)/(guarded)/work-schedule/monthly/_components/ScheduleMatrix.tsx`
- `src/app/(app)/(guarded)/work-schedule/monthly/page.tsx`
- `src/app/(app)/(guarded)/work-schedule/page.tsx`
- `src/app/(app)/(guarded)/work-schedule/positions/page.tsx`
- `src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleMatrixReport.tsx`
- `src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportClient.tsx`
- `src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportTabs.tsx`
- `src/app/(app)/(guarded)/work-schedule/report/page.tsx`
- `src/db/schema/shift-types.ts`
- `src/lib/utils/night-hours.test.ts`
- `src/lib/utils/night-hours.ts`
- `src/lib/validators/shift-types.ts`
- `src/server/actions/monthly-schedule.ts`
- `src/server/actions/schedule-report.ts`
- `src/server/actions/work-schedule.ts`

## hr (73)

- `scripts/check-chuka.ts`
- `scripts/create-children-table.ts`
- `scripts/fix-chuka.ts`
- `src/app/(app)/(guarded)/hr/[id]/_components/BasicInfoTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/CompetencyTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/EducationTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/EmployeeDetailTabs.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/EmployeeShiftTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/EmploymentTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/ExtraTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/FamilyTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/LegalTab.tsx`
- `src/app/(app)/(guarded)/hr/[id]/_components/PhotoUploadButton.tsx`
- `src/app/(app)/(guarded)/hr/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/hr/[id]/page.tsx`
- `src/app/(app)/(guarded)/hr/_components/EmployeeForm.tsx`
- `src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx`
- `src/app/(app)/(guarded)/hr/change-requests/_components/ChangeRequestsTable.tsx`
- `src/app/(app)/(guarded)/hr/change-requests/page.tsx`
- `src/app/(app)/(guarded)/hr/children/_components/ChildrenAgeBarChart.tsx`
- `src/app/(app)/(guarded)/hr/children/_components/ChildrenFilter.tsx`
- `src/app/(app)/(guarded)/hr/children/_components/ChildrenTable.tsx`
- `src/app/(app)/(guarded)/hr/children/page.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/AgeBarChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/CompetencyHorizontalBar.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/DisabilityBreakdownCard.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/EducationBarChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/GenderDonutChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/HrDashboardFilters.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/LanguageBarChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/LeaveBreakdownCard.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/MetricCards.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/PositionTypeDonutChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/RetirementAlertCard.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/ServiceDurationBarChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/TaskMetricCards.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/TopPerformersTable.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/UnitHorizontalBarChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/_components/UnitTaskComparisonChart.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/loading.tsx`
- `src/app/(app)/(guarded)/hr/dashboard/page.tsx`
- `src/app/(app)/(guarded)/hr/new/page.tsx`
- `src/app/(app)/(guarded)/hr/page.tsx`
- `src/app/(app)/my-profile/_components/BirthdayPrivacyToggle.tsx`
- `src/app/(app)/my-profile/_components/ChangePasswordSection.tsx`
- `src/app/(app)/my-profile/_components/MyPhotoUploadButton.tsx`
- `src/app/(app)/my-profile/page.tsx`
- `src/app/api/hr/children/export/route.ts`
- `src/db/schema/employee-change-requests.ts`
- `src/db/schema/employee-details.ts`
- `src/db/schema/employee-employment.ts`
- `src/db/schema/employee-extra.ts`
- `src/db/schema/employee-profiles.ts`
- `src/lib/utils/employee-order.ts`
- `src/lib/utils/parse-register.test.ts`
- `src/lib/utils/parse-register.ts`
- `src/lib/utils/service-duration.test.ts`
- `src/lib/utils/service-duration.ts`
- `src/lib/validators/employee-change-requests.ts`
- `src/lib/validators/employee-details.ts`
- `src/lib/validators/employee-employment.ts`
- `src/lib/validators/employee-extra.ts`
- `src/lib/validators/employees.ts`
- `src/server/actions/employee-change-requests.ts`
- `src/server/actions/employee-details.ts`
- `src/server/actions/employee-employment.ts`
- `src/server/actions/employee-extra.ts`
- `src/server/actions/employees.ts`
- `src/server/actions/hr-dashboard.ts`
- `src/server/actions/hr-file-upload.ts`
- `src/server/actions/my-profile.ts`
- `test-hr-debug.mjs`
- `test-hr.mjs`

## announcements (18)

- `src/app/(app)/(guarded)/announcements/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/announcements/[id]/page.tsx`
- `src/app/(app)/(guarded)/announcements/_components/AnnouncementActions.tsx`
- `src/app/(app)/(guarded)/announcements/_components/AnnouncementCard.tsx`
- `src/app/(app)/(guarded)/announcements/_components/AnnouncementFileUpload.tsx`
- `src/app/(app)/(guarded)/announcements/_components/AnnouncementReactionsBar.tsx`
- `src/app/(app)/(guarded)/announcements/_components/AudienceSelector.tsx`
- `src/app/(app)/(guarded)/announcements/_components/EditAnnouncementForm.tsx`
- `src/app/(app)/(guarded)/announcements/_components/NewAnnouncementForm.tsx`
- `src/app/(app)/(guarded)/announcements/_components/ReactionDetailsSection.tsx`
- `src/app/(app)/(guarded)/announcements/_components/ReadStatusSection.tsx`
- `src/app/(app)/(guarded)/announcements/manage/page.tsx`
- `src/app/(app)/(guarded)/announcements/new/page.tsx`
- `src/app/(app)/(guarded)/announcements/page.tsx`
- `src/db/schema/announcements.ts`
- `src/lib/validators/announcements.ts`
- `src/server/actions/announcement-file-upload.ts`
- `src/server/actions/announcements.ts`

## chat (22)

- `src/app/(app)/(guarded)/chat/_components/ChatClient.tsx`
- `src/app/(app)/(guarded)/chat/_components/ConversationList.tsx`
- `src/app/(app)/(guarded)/chat/_components/GroupChatModal.tsx`
- `src/app/(app)/(guarded)/chat/_components/GroupInfoModal.tsx`
- `src/app/(app)/(guarded)/chat/_components/MessageArea.tsx`
- `src/app/(app)/(guarded)/chat/_components/NewChatModal.tsx`
- `src/app/(app)/(guarded)/chat/_components/ReactionBar.tsx`
- `src/app/(app)/(guarded)/chat/_components/emoji-categories.ts`
- `src/app/(app)/(guarded)/chat/_components/message-utils.tsx`
- `src/app/(app)/(guarded)/chat/page.tsx`
- `src/app/api/chat/stream/route.ts`
- `src/components/chat/ChatListPanel.tsx`
- `src/components/chat/ChatProvider.tsx`
- `src/components/chat/FloatingChatIcon.tsx`
- `src/components/chat/GlobalChatUI.tsx`
- `src/components/chat/MiniChatWindow.tsx`
- `src/db/schema/chat.ts`
- `src/hooks/use-chat-sse.ts`
- `src/lib/chat-emitter.ts`
- `src/server/actions/chat-group.ts`
- `src/server/actions/chat-upload.ts`
- `src/server/actions/chat.ts`

## feed (21)

- `src/app/(app)/(guarded)/feed/_components/AutoCelebrationCard.tsx`
- `src/app/(app)/(guarded)/feed/_components/CommentSection.tsx`
- `src/app/(app)/(guarded)/feed/_components/FeedList.tsx`
- `src/app/(app)/(guarded)/feed/_components/FeedPageClient.tsx`
- `src/app/(app)/(guarded)/feed/_components/FeedPost.tsx`
- `src/app/(app)/(guarded)/feed/_components/FeedReactionBar.tsx`
- `src/app/(app)/(guarded)/feed/_components/FeedSidebar.tsx`
- `src/app/(app)/(guarded)/feed/_components/KudosCard.tsx`
- `src/app/(app)/(guarded)/feed/_components/MediaGrid.tsx`
- `src/app/(app)/(guarded)/feed/_components/MediaViewer.tsx`
- `src/app/(app)/(guarded)/feed/_components/PollCard.tsx`
- `src/app/(app)/(guarded)/feed/_components/PostComposer.tsx`
- `src/app/(app)/(guarded)/feed/page.tsx`
- `src/components/shared/EmojiPicker.tsx`
- `src/db/schema/feed.ts`
- `src/lib/emoji-categories.ts`
- `src/lib/utils/emoji.ts`
- `src/server/actions/feed-auto.ts`
- `src/server/actions/feed-poll.ts`
- `src/server/actions/feed-upload.ts`
- `src/server/actions/feed.ts`

## files (13)

- `src/app/(app)/(guarded)/files/[folderId]/page.tsx`
- `src/app/(app)/(guarded)/files/_components/create-folder-dialog.tsx`
- `src/app/(app)/(guarded)/files/_components/file-preview-dialog.tsx`
- `src/app/(app)/(guarded)/files/_components/files-explorer.tsx`
- `src/app/(app)/(guarded)/files/_components/folder-shares-dialog.tsx`
- `src/app/(app)/(guarded)/files/_components/move-dialog.tsx`
- `src/app/(app)/(guarded)/files/_components/rename-dialog.tsx`
- `src/app/(app)/(guarded)/files/_components/upload-file-dialog.tsx`
- `src/app/(app)/(guarded)/files/page.tsx`
- `src/app/api/files/[fileId]/download/route.ts`
- `src/db/schema/files.ts`
- `src/lib/validators/files.ts`
- `src/server/actions/file-repository.ts`

## letters (12)

- `src/app/(app)/(guarded)/letters/[id]/page.tsx`
- `src/app/(app)/(guarded)/letters/_components/LetterRecipientSelector.tsx`
- `src/app/(app)/(guarded)/letters/_components/LetterRecipientsSection.tsx`
- `src/app/(app)/(guarded)/letters/_components/LetterReplySection.tsx`
- `src/app/(app)/(guarded)/letters/_components/LettersListClient.tsx`
- `src/app/(app)/(guarded)/letters/_components/NewLetterForm.tsx`
- `src/app/(app)/(guarded)/letters/new/page.tsx`
- `src/app/(app)/(guarded)/letters/page.tsx`
- `src/db/schema/letters.ts`
- `src/lib/validators/letters.ts`
- `src/server/actions/letter-image-upload.ts`
- `src/server/actions/letters.ts`

## requests (18)

- `src/app/(app)/(guarded)/requests/[id]/page.tsx`
- `src/app/(app)/(guarded)/requests/_components/AssigneeSelector.tsx`
- `src/app/(app)/(guarded)/requests/_components/NewRequestForm.tsx`
- `src/app/(app)/(guarded)/requests/_components/RequestDetail.tsx`
- `src/app/(app)/(guarded)/requests/_components/RequestListClient.tsx`
- `src/app/(app)/(guarded)/requests/new/page.tsx`
- `src/app/(app)/(guarded)/requests/page.tsx`
- `src/app/(app)/(guarded)/requests/report/_components/RequestByAssigneeTable.tsx`
- `src/app/(app)/(guarded)/requests/report/_components/RequestMetricCards.tsx`
- `src/app/(app)/(guarded)/requests/report/_components/RequestPriorityChart.tsx`
- `src/app/(app)/(guarded)/requests/report/_components/RequestReportClient.tsx`
- `src/app/(app)/(guarded)/requests/report/_components/RequestTrendChart.tsx`
- `src/app/(app)/(guarded)/requests/report/page.tsx`
- `src/app/api/requests/attachments/[attachmentId]/route.ts`
- `src/db/schema/service-requests.ts`
- `src/lib/validators/service-requests.ts`
- `src/server/actions/service-request-file-upload.ts`
- `src/server/actions/service-requests.ts`

## briefings (13)

- `src/app/(app)/(guarded)/briefings/report/_components/BriefingFilters.tsx`
- `src/app/(app)/(guarded)/briefings/report/_components/BriefingSummaryCards.tsx`
- `src/app/(app)/(guarded)/briefings/report/_components/DailyRateChart.tsx`
- `src/app/(app)/(guarded)/briefings/report/_components/EmployeeMatrixTable.tsx`
- `src/app/(app)/(guarded)/briefings/report/loading.tsx`
- `src/app/(app)/(guarded)/briefings/report/page.tsx`
- `src/app/(app)/(guarded)/safety-briefings/_components/SafetyBriefingsClient.tsx`
- `src/app/(app)/(guarded)/safety-briefings/page.tsx`
- `src/components/shared/DailyBriefingModal.tsx`
- `src/db/schema/briefings.ts`
- `src/lib/validators/briefings.ts`
- `src/server/actions/briefing-image-upload.ts`
- `src/server/actions/daily-briefing.ts`

## org-values (5)

- `src/app/(app)/(guarded)/settings/values/_components/ValuesClient.tsx`
- `src/app/(app)/(guarded)/settings/values/page.tsx`
- `src/app/(app)/(guarded)/vision/_components/VisionForm.tsx`
- `src/app/(app)/(guarded)/vision/page.tsx`
- `src/server/actions/org-values.ts`

## audit (9)

- `scripts/check-audit-table.ts`
- `scripts/create-audit-logs-table.ts`
- `src/app/(app)/(guarded)/audit-logs/_components/AuditLogsClient.tsx`
- `src/app/(app)/(guarded)/audit-logs/page.tsx`
- `src/app/api/audit-logs/export/route.ts`
- `src/db/schema/audit.ts`
- `src/lib/audit-labels.ts`
- `src/lib/audit.ts`
- `src/server/actions/audit.ts`

## notifications (7)

- `src/app/(app)/(guarded)/notifications/_components/MarkAllReadButton.tsx`
- `src/app/(app)/(guarded)/notifications/_components/NotificationItem.tsx`
- `src/app/(app)/(guarded)/notifications/page.tsx`
- `src/components/layout/notification-bell.tsx`
- `src/db/schema/notifications.ts`
- `src/lib/notify.ts`
- `src/server/actions/notifications.ts`

## dashboard (3)

- `src/app/(app)/(guarded)/dashboard/_components/MetricCard.tsx`
- `src/app/(app)/(guarded)/dashboard/_components/RecentActivity.tsx`
- `src/app/(app)/(guarded)/dashboard/page.tsx`

## auth-rbac (26)

- `scripts/backfill-permissions.ts`
- `scripts/check-org-roles.ts`
- `src/app/(app)/(guarded)/forbidden/page.tsx`
- `src/app/(app)/(guarded)/roles/[id]/edit/_components/PermissionsSection.tsx`
- `src/app/(app)/(guarded)/roles/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/roles/_components/RoleForm.tsx`
- `src/app/(app)/(guarded)/roles/_components/RolesTable.tsx`
- `src/app/(app)/(guarded)/roles/new/page.tsx`
- `src/app/(app)/(guarded)/roles/page.tsx`
- `src/app/(auth)/layout.tsx`
- `src/app/(auth)/login/page.tsx`
- `src/app/(change-password)/change-password/page.tsx`
- `src/app/(change-password)/layout.tsx`
- `src/app/api/auth/[...all]/route.ts`
- `src/components/providers/permissions-provider.tsx`
- `src/components/shared/NoAccessScreen.tsx`
- `src/db/schema/rbac.ts`
- `src/lib/auth/client.ts`
- `src/lib/auth/server.ts`
- `src/lib/default-roles.ts`
- `src/lib/no-access-guard.ts`
- `src/lib/rbac/index.ts`
- `src/lib/validators/roles.ts`
- `src/proxy.ts`
- `src/server/actions/change-password.ts`
- `src/server/actions/roles.ts`

## org-structure (48)

- `scripts/fix-order-indexes.ts`
- `src/app/(app)/(guarded)/organizations/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/organizations/_components/OrganizationForm.tsx`
- `src/app/(app)/(guarded)/organizations/_components/OrganizationsTable.tsx`
- `src/app/(app)/(guarded)/organizations/new/page.tsx`
- `src/app/(app)/(guarded)/organizations/page.tsx`
- `src/app/(app)/(guarded)/positions/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/positions/_components/PositionForm.tsx`
- `src/app/(app)/(guarded)/positions/_components/PositionsTable.tsx`
- `src/app/(app)/(guarded)/positions/new/page.tsx`
- `src/app/(app)/(guarded)/positions/page.tsx`
- `src/app/(app)/(guarded)/units/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/units/_components/OrgPickerSelect.tsx`
- `src/app/(app)/(guarded)/units/_components/OrgUnitForm.tsx`
- `src/app/(app)/(guarded)/units/_components/OrgUnitNode.tsx`
- `src/app/(app)/(guarded)/units/_components/OrgUnitTree.tsx`
- `src/app/(app)/(guarded)/units/new/page.tsx`
- `src/app/(app)/(guarded)/units/page.tsx`
- `src/app/(app)/(guarded)/units/types/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/units/types/_components/UnitTypeForm.tsx`
- `src/app/(app)/(guarded)/units/types/_components/UnitTypeTable.tsx`
- `src/app/(app)/(guarded)/units/types/new/page.tsx`
- `src/app/(app)/(guarded)/units/types/page.tsx`
- `src/app/(app)/(guarded)/users/[id]/edit/_components/AssignmentsSection.tsx`
- `src/app/(app)/(guarded)/users/[id]/edit/_components/PasswordResetSection.tsx`
- `src/app/(app)/(guarded)/users/[id]/edit/_components/UserRolesSection.tsx`
- `src/app/(app)/(guarded)/users/[id]/edit/page.tsx`
- `src/app/(app)/(guarded)/users/_components/UserForm.tsx`
- `src/app/(app)/(guarded)/users/_components/UsersTable.tsx`
- `src/app/(app)/(guarded)/users/new/page.tsx`
- `src/app/(app)/(guarded)/users/page.tsx`
- `src/components/shared/UnitCombobox.tsx`
- `src/db/schema/organizations.ts`
- `src/db/schema/users.ts`
- `src/lib/get-brand-color.ts`
- `src/lib/get-org-branding.ts`
- `src/lib/unit-types-defaults.ts`
- `src/lib/utils/unit-colors.ts`
- `src/lib/validators/org-units.ts`
- `src/lib/validators/organizations.ts`
- `src/lib/validators/positions.ts`
- `src/lib/validators/unit-types.ts`
- `src/lib/validators/users.ts`
- `src/server/actions/org-units.ts`
- `src/server/actions/organizations.ts`
- `src/server/actions/positions.ts`
- `src/server/actions/unit-types.ts`
- `src/server/actions/users.ts`

## platform (121)

- `.dockerignore`
- `.env.example`
- `.gitattributes`
- `.gitignore`
- `CLAUDE.md`
- `DEPLOYMENT.md`
- `Dockerfile`
- `README.md`
- `components.json`
- `dbpush_err.txt`
- `dbpush_out.txt`
- `docker-compose.yml`
- `docker-entrypoint.sh`
- `drizzle.config.ts`
- `eslint.config.mjs`
- `next.config.ts`
- `package-lock.json`
- `package.json`
- `postcss.config.mjs`
- `public/uploads/logos/.gitkeep`
- `public_uploads_backup_before_move/logos/.gitkeep`
- `push-err.txt`
- `push-input.txt`
- `push-out.txt`
- `push_err.txt`
- `push_out.txt`
- `scripts/backup-db.ps1`
- `scripts/backup-db.sh`
- `scripts/cleanup-test-data.ts`
- `scripts/kill-idle-pg.sh`
- `scripts/migrate-uploads-to-private.ts`
- `scripts/seed.ts`
- `src/app/(app)/(guarded)/layout.tsx`
- `src/app/(app)/(guarded)/settings/page.tsx`
- `src/app/(app)/layout.tsx`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/page.module.css`
- `src/app/page.tsx`
- `src/app/uploads/[...path]/route.ts`
- `src/components/layout/app-shell.tsx`
- `src/components/layout/header.tsx`
- `src/components/layout/sidebar.tsx`
- `src/components/shared/AudienceSelector.tsx`
- `src/components/shared/ConfirmDialog.tsx`
- `src/components/shared/DataTable.tsx`
- `src/components/shared/EmptyState.tsx`
- `src/components/shared/FileAttachment.tsx`
- `src/components/shared/LocationCombobox.tsx`
- `src/components/shared/MapLocationPicker.tsx`
- `src/components/shared/PageHeader.tsx`
- `src/components/shared/RichTextContent.tsx`
- `src/components/shared/RichTextEditor.tsx`
- `src/components/shared/StatusBadge.tsx`
- `src/components/shared/UserAvatar.tsx`
- `src/components/shared/form/FormActions.tsx`
- `src/components/shared/form/FormField.tsx`
- `src/components/shared/form/index.ts`
- `src/components/shared/index.ts`
- `src/components/shared/map/MapLocationPickerClient.tsx`
- `src/components/theme-provider.tsx`
- `src/components/theme-toggle.tsx`
- `src/components/ui/badge.tsx`
- `src/components/ui/button.tsx`
- `src/components/ui/checkbox.tsx`
- `src/components/ui/dialog.tsx`
- `src/components/ui/input.tsx`
- `src/components/ui/label.tsx`
- `src/components/ui/select.tsx`
- `src/components/ui/separator.tsx`
- `src/components/ui/sheet.tsx`
- `src/components/ui/switch.tsx`
- `src/components/ui/tabs.tsx`
- `src/components/ui/textarea.tsx`
- `src/db/index.ts`
- `src/db/migrations/0000_peaceful_living_tribunal.sql`
- `src/db/migrations/0001_little_the_renegades.sql`
- `src/db/migrations/0002_open_molly_hayes.sql`
- `src/db/migrations/0003_flashy_johnny_storm.sql`
- `src/db/migrations/0004_small_dreaming_celestial.sql`
- `src/db/migrations/0005_futuristic_annihilus.sql`
- `src/db/migrations/0006_late_cannonball.sql`
- `src/db/migrations/0007_rainy_wallow.sql`
- `src/db/migrations/0008_cooing_eternals.sql`
- `src/db/migrations/0009_tense_thunderbolts.sql`
- `src/db/migrations/0010_normal_talisman.sql`
- `src/db/migrations/0011_task_parent.sql`
- `src/db/migrations/0011_wet_karen_page.sql`
- `src/db/migrations/0012_meetings.sql`
- `src/db/migrations/0013_must_change_password.sql`
- `src/db/migrations/0014_group_tasks.sql`
- `src/db/migrations/meta/0000_snapshot.json`
- `src/db/migrations/meta/0001_snapshot.json`
- `src/db/migrations/meta/0002_snapshot.json`
- `src/db/migrations/meta/0003_snapshot.json`
- `src/db/migrations/meta/0004_snapshot.json`
- `src/db/migrations/meta/0005_snapshot.json`
- `src/db/migrations/meta/0006_snapshot.json`
- `src/db/migrations/meta/0007_snapshot.json`
- `src/db/migrations/meta/0008_snapshot.json`
- `src/db/migrations/meta/0009_snapshot.json`
- `src/db/migrations/meta/0010_snapshot.json`
- `src/db/migrations/meta/0011_snapshot.json`
- `src/db/migrations/meta/_journal.json`
- `src/db/schema/index.ts`
- `src/hooks/use-is-mobile.ts`
- `src/lib/data/mongolia-locations.ts`
- `src/lib/format-time.ts`
- `src/lib/sanitize.ts`
- `src/lib/storage/index.ts`
- `src/lib/storage/local.ts`
- `src/lib/storage/types.ts`
- `src/lib/utils.ts`
- `src/lib/utils/format-short-name.ts`
- `src/lib/utils/format.test.ts`
- `src/lib/utils/format.ts`
- `src/lib/validators/messages.ts`
- `src/server/actions/types.ts`
- `src/types/index.ts`
- `tsconfig.json`
- `vitest.config.ts`
