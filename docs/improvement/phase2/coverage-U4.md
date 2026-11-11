# Coverage U4 (оролцоо): quiz, crossword, wordsearch, surveys, announcements, feed, chat

| Q/олдвор | Дүрэм (товч) | Тест (файл) | Төлөв |
|---|---|---|---|
| Q-14 (1) | Оноо тооцоо points-оор, босго, Math.round | src/lib/quiz/attempt-scoring.test.ts | pass |
| Q-14 (1) / QUIZ-005 | Дүнг илгээх үед snapshot (points одоогийн quiz_questions-оос JOIN-оор уншигдана) | - | гаргаагүй: алдаа DB query-д (JOIN), цэвэр логик биш; snapshot багана шаардана (4-р үе шат) |
| Q-14 (2) | KPI/цолд хамгийн сайн оролдлого | - | гаргаагүй: SQL агрегат (kpi/badges нь U1-ийн файл) |
| QUIZ-013 | Math.round босго | attempt-scoring.test.ts (одоогийн ажиллагаа) | pass |
| QUIZ-001/002/003/004/006/011/012 | UI overlay, resultVisibility, live review, path traversal, XSS, tick | - | e2e / гаргаагүй: IO/DB/UI |
| Q-17 / CW-002 | Хаахад хоосон draft-тай in_progress ч 0 оноотой auto_finished | src/lib/crossword/close.test.ts | known-bug CW-002 |
| Q-17 | Бүтэн зөв эсвэл 0 grading; фаз; wordsearch оноо (хоосон=0) | crossword/close.test.ts, wordsearch/close-score.test.ts | pass |
| Q-17 / WS-004 | WS хаахад бүх in_progress дуусна (код нийцнэ) | wordsearch/close-score.test.ts (оноо хэсэг) | pass (хаалтын query нь DB: e2e) |
| Q-17 / CW-003 | unpublishCrossword оролдлоготой бол хориглох | - | гаргаагүй: attempt count DB query нэмэх шаардлагатай (query-ийн тоо өөрчлөгдөнө) |
| CW-001, WS-001 | raw SQL-д JS Date параметр | - | гаргаагүй: SQL/DB-ийн ажиллагаа (e2e) |
| CW-004 | Үүсгэгч өөрийн торыг харахгүй | - | гаргаагүй: DB query |
| Q-26 | Compliance exempt (super-admin, quiz:manage, organizations:update) | src/lib/compliance-guard.test.ts | pass |
| Q-26 / QUIZ-007 | fail-open алдааг log-д бүртгэх | - | гаргаагүй: catch блок DB-тэй; log нэмэх нь 4-р үе шат |
| Q-30 / ANN-005 | "дэд нэгжүүдийг оруулах" сонголт, resolveUnitAudience | - | хэрэгжээгүй (4-р үе шат) |
| ANN-004 | Хоосон targetIds-тэй units/users зарлал | src/lib/validators/announcements.test.ts | known-bug ANN-004 |
| Q-32 / CW-005, SURV-006, QUIZ-008 | "all" динамик, бусад snapshot | - | гаргаагүй: audience нь DB-д суурилсан (e2e); QUIZ-008 хэрэгжээгүй |
| Q-33 / ANN-003, CHAT-001, FEED-002, ANN-001/002 | Нэгдсэн validateUpload | - | хэрэгжээгүй (4-р үе шат; U3 files-ийн helper) |
| Q-34 / ANN-009 | Зарлалын агуулга ≤20 000 | validators/announcements.test.ts | known-bug ANN-009 |
| Q-34 | Зарлалын гарчиг ≤500, хоосон агуулга татгалзана | validators/announcements.test.ts | pass |
| Q-34 / CHAT-005 | Чат илгээхэд ≤5 000 | - | гаргаагүй: sendMessage-д шалгалт байхгүй, editMessage-д inline `>5000`; нэг мөр шалгалтыг гаргах нь тест-only эрсдэл (action нь аль хэдийн inline) |
| Q-34 feed | feed сэтгэгдэл/пост урт | - | гаргаагүй: validator байхгүй (inline) |
| Q-48 (1) SURV-005 | isMandatory зөвхөн сануулга | - | e2e (gate код байхгүй) |
| Q-48 (2) SURV-001/002 | Анонимын мэдэгдэл, тайлангийн босго ≥5 | - | e2e/UI; SURV-002 гаргаагүй: survey-report.ts 160 мөр DB агрегат |
| Q-48 (3) | Хариулах цонх (opens/closes) | src/lib/survey/survey-rules.test.ts | pass |
| Q-48 (3) SURV-003 | closes_at өнгөрвөл статус автомат closed | - | гаргаагүй: статус шинэчлэлт DB-д; production-д дуудагдах цэвэр функц байхгүй |
| Q-49 survey | Төлөвийн хүснэгт: зөвхөн draft нийтлэнэ, closed буцахгүй | survey-rules.test.ts | pass |
| Q-49 / SURV-004 | draft → closed хориглох | survey-rules.test.ts | known-bug SURV-004 |
| Q-49 crossword | status normalize, фаз | crossword/close.test.ts | pass |
| Q-49 / "reopen" action | Терминал буцахгүй, зөвхөн reopen (audit) | - | хэрэгжээгүй (4-р үе шат); crossword `reopenCrossword` байгаа ч WHERE guard DB-д |
| Q-59 / WS-003 | Оролцогчоос үг цуглуулах урсгал | - | хэрэгжээгүй (4-р үе шат) |
| CHAT-002/003/004/006/007/008/009 | UI гацалт, markAsRead, replyTo, mention notify, SSE, perf, утас | - | e2e / гаргаагүй: DB/IO |
| FEED-001/003/005 | Зөвхөн медиа пост, сэтгэгдэл limit 50, давхар авто пост | - | гаргаагүй: UI/DB |
| FEED-004 | Авто постын timezone | - | гар |
| ANN-006/007 | Дуусах огнооны TZ, markRead аудитори | - | гаргаагүй: DB/inline огнооны хөрвүүлэлт (EditAnnouncementForm UI) |
| WS-002, WS-005, WS-006, QUIZ-010, CHAT-007 | forbidden/SSE/rate limit | - | e2e |

## Гаргасан функцүүд
- `src/lib/quiz/attempt-scoring.ts` (`scoreAttemptQuestions`) -> `src/server/actions/quiz-take.ts` `finalizeAttempt` (оноо/хувь/passed тооцох хэсэг)
- `src/lib/crossword/close.ts` (`isFinalizableDraft`) -> `src/server/actions/crossword.ts` `closeCrossword` `toFinalize` filter
- `src/lib/survey/window.ts` (`windowState`) -> `src/server/actions/survey-take.ts` (3 газар; local функцийг зөөв)
- `src/lib/survey/transitions.ts` (`publishSurveyStatusError`, `closeSurveyStatusError`) -> `src/server/actions/survey.ts` `publishSurvey`, `closeSurvey`

## Тэмдэглэл
- Тест шинэ файлууд: quiz/attempt-scoring.test.ts, crossword/close.test.ts, wordsearch/close-score.test.ts, survey/survey-rules.test.ts, validators/announcements.test.ts, compliance-guard.test.ts (src/lib/ дор).
- compliance-guard.test.ts `@/db`-г vi.mock хийдэг (import дээр DB холболт үүсэхээс сэргийлнэ).
