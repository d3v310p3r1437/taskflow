# Шалгах олдворууд — G4

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| BADGE-001 | Ноцтой | Tier босго 0 (эсвэл хоосон→0) зөвшөөрөгддөг тул бүх идэвхтэй ажилтанд tier автоматаар олгогдоно, буцаах арга үгүй | `src/server/actions/badges.ts:67,74`; `src/lib/badges/compute.ts:19-25,115-124`; `src/lib/ |
| CW-001 | Ноцтой | Админ "Хаах" дарахад идэвхтэй оролдлого байвал raw SQL-д JS `Date` параметр дамжуулж алдаа гарна (WS-001-тэй ижил үндсэн шалтгаан) | `src/server/actions/crossword.ts:823` (`submitted_at = ${now}`); catch: `crossword.ts:888- |
| QUIZ-001 | Ноцтой | Хугацаа дууссан in_progress attempt нээхэд "автоматаар илгээгдэж байна" overlay-д мөнхөд гацна | `src/app/(app)/(guarded)/quiz/[id]/take/_components/QuizTakeClient.tsx:40-41,67-69`; `src/ |
| QUIZ-002 | Ноцтой | resultVisibility="answers" үед оролдлого үлдсэн байхад зөв хариулт ил гарна | `src/server/actions/quiz-take.ts:615-616,745-790` |
| QUIZ-003 | Ноцтой | Live тэмцээн явж байхад оролцогч бүх асуултын зөв хариултыг `getLiveReview`-ээр авна | `src/server/actions/quiz-live.ts:666-741` (`correctAnswerText` ~мөр 720-735) |
| QUIZ-005 | Ноцтой | Асуулт засахад хариултыг DELETE+INSERT хийдэг; оноо `points` өнөөгийн утгаар тооцогдоно (Q-14 зөрчил) | `src/server/actions/quiz-questions.ts:580-591`; `src/server/actions/quiz-take.ts:128-177` |
| QUIZ-006 | Ноцтой | Асуултын зургийн устгал: `imageUrl` дурын string-ийг шалгалтгүй `unlink`-д дамжуулна (path traversal) | `src/server/actions/quiz-questions.ts:24-34,598,681,813`; `src/lib/validators/quiz.ts:24,3 |
| QUIZ-012 | Ноцтой | Live tick restart дээр сесс гацна; давхар сесс lock-гүй | `src/lib/live-quiz-tick.ts:28-43`; `src/server/actions/quiz-live.ts:90-98,169,357` |
| WS-001 | Ноцтой | U-11б: "Хаахад алдаа гарлаа" — идэвхтэй оролдлоготой үг олдогийг хаахад raw SQL-д JS `Date` параметр алдаа өгч rollback болно | `src/server/actions/wordsearch.ts:903` (`submitted_at = ${now}`); catch: `wordsearch.ts:95 |
| BADGE-002 | Дунд | Q-18 (1): `kudos_received` устгагдсан постыг тоолдог (хоёр метрик зөрнө) | `src/lib/badges/metrics.ts:109-119` (received), `:121-138` (given) |
| BADGE-003 | Дунд | Өдөр тутмын тооцоо алдаа залгиж, тэр өдөр дахин оролдохгүй; layout-д блоклоно; транзакц бус claim | `src/server/actions/badges-auto.ts:26-27,38-40,55-66`; `src/app/(app)/layout.tsx:61` |
| BADGE-004 | Дунд | Q-18: `compute.ts` зэрэгцээ тооцоонд "tier буурахгүй" зөвхөн app-level | `src/lib/badges/compute.ts:116-150` |
| BADGE-005 | Дунд | Тайлбар/icon цэвэрлэхэд өмнөх утга сэргэнэ; backfill scripts org шүүлтгүй | `src/app/(app)/(guarded)/settings/badges/_components/BadgesClient.tsx:136-145` (баримтаар) |
| CW-002 | Дунд | Хаахад хоосон `draft_answers`-тай in_progress оролдлого in_progress хэвээр үлдэнэ (Q-17 зөрчил) | `src/server/actions/crossword.ts:790-803` (`toFinalize` filter), `:806` (`skippedCount`) |
| CW-003 | Дунд | `unpublishCrossword` оролдлоготой тор ноорог руу буцаахыг шалгахгүй (Q-17 зөрчил); мэдэгдэл/confirm үгүй | `src/server/actions/crossword.ts:608-624`; харьцуул `src/server/actions/wordsearch.ts:667- |
| CW-004 | Дунд | Үүсгэгч өөрийн торыг жагсаалтад харахгүй (participant боловч target биш) | `src/server/actions/crossword.ts:239-245`; `src/server/actions/crossword-play.ts:151-176` |
| QUIZ-004 | Дунд | `getLiveSessionState` participant биш org-ийн хэнд ч идэвхтэй асуулт өгнө; active асуулттай хамт `explanation` клиентэд очно | `src/server/actions/quiz-live.ts:596-618`; `src/lib/live-quiz-queries.ts:167-198,255-290`; |
| QUIZ-007 | Дунд | Compliance gate-ийн fail-open алдааг log-д бүртгэдэггүй (Q-26) | `src/lib/compliance-guard.ts:69-71`; `src/app/(app)/(guarded)/layout.tsx:40-54` |
| QUIZ-008 | Дунд | Заавал тестийн аудитори snapshot: шинэ ажилтан gate-д автоматаар орохгүй, хугацаа ажилд орсон өдрөөс эхлэхгүй (Q-32) | `src/lib/compliance-guard.ts:55-58`; `src/server/actions/quiz.ts:218-270`; `src/lib/quiz/a |
| QUIZ-009 | Дунд | Compliance: publish-ийн дараа асуулт идэвхгүй болбол чимээгүй цөөн асуулт / "noqs" (тэнцэх боломжгүй) | `src/server/actions/quiz-take.ts:380-397`; `src/server/actions/quiz.ts:495-522` |
| QUIZ-010 | Дунд | `/quiz/bank` quiz:manage-гүй хэрэглэгчид /forbidden биш client error boundary харуулна (шалтгаан: loading.tsx + page доторх redirect) | `src/app/(app)/(guarded)/quiz/bank/page.tsx:9-12`; `src/app/(app)/(guarded)/quiz/bank/load |
| QUIZ-011 | Дунд | Гэрчилгээний PDF: `orgName/userName/quizTitle`-ийг escape-гүй `innerHTML`-д хийдэг (XSS) | `src/app/(app)/(guarded)/quiz/attempts/[id]/_components/CertificateButton.tsx:45-65` |
| QUIZ-013 | Дунд | `deleteQuestion` ашиглагдсан эсэхийг шалгахгүй; `finalizeAttempt` status guard-гүй, `Math.round` босго | `src/server/actions/quiz-questions.ts:654-677`; `src/server/actions/quiz-take.ts:176-188,4 |
| SURV-001 | Дунд | Q-48 (2): хариулагчид "нэр нууц" гэж мэдэгдэх ч системд user_id хадгалагддаг гэсэн мэдэгдэл байхгүй; админы формын текст буруу | `src/app/(app)/(guarded)/surveys/[id]/respond/_components/SurveyRespondClient.tsx:101-105` |
| SURV-002 | Дунд | Q-48 (2): нэр нууц тайлангийн доод босго (≥5) байхгүй — цөөн хариулагчтай үед хүн таарна | `src/server/actions/survey-report.ts:58-221` (босго үгүй), `:181-186` (текст хариулт DB да |
| SURV-003 | Дунд | Q-48 (3): `closes_at` өнгөрсөн ч статус `published` хэвээр (автомат closed болгодоггүй) | `src/server/actions/survey-take.ts:67-71,181-183,299-301`; `src/server/actions/survey.ts:5 |
| SURV-004 | Дунд | `publishSurvey`/`closeSurvey` check→act атомик биш; draft-ыг шууд closed болгож болно | `src/server/actions/survey.ts:447,461-464,523-528` |
| WS-002 | Дунд | `/wordsearch/report` эрхгүй хэрэглэгчид HTTP 500 (/forbidden биш) | `src/server/actions/wordsearch-report.ts:174-175`; `src/app/(app)/(guarded)/wordsearch/rep |
| WS-003 | Дунд | Q-59 (оролцогчоос үг цуглуулах урсгал) хэрэгжээгүй | `src/db/schema/wordsearch.ts` (collect/submission хүснэгт үгүй); `src/server/actions/words |
