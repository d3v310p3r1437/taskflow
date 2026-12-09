# Production: RM-07 Batch 2 — 61 хүснэгтэд RLS (image + SQL)

**Эх сурвалж:** PR (branch `improve/rm-07-batch2`). `DEPLOYMENT.md`-ийн «RLS 3-р шат» хэсэг, D-52, `PRODUCTION_ROLLOUT_rm07-batch1.md`.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй: команд бэлдэж, гаралтыг хянаж, дараагийн алхмыг зөвшөөрөөд «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** эхлээд **image**, дараа нь **SQL** (`docs/improvement/migrations/rm07-batch2-rls.sql`). Env болон баганын schema өөрчлөгдөхгүй.
- Image солих үед апп хэдэн секунд restart хийнэ.
- SQL ажиллахад 61 хүснэгтэд миллисекундын ACCESS EXCLUSIVE түгжээ авна.

Хүснэгтүүд модулиар:
- **Quiz:** `quiz_categories, quiz_questions, quiz_answers, quizzes, quiz_composition, quiz_targets, quiz_attempts, quiz_attempt_questions`
- **Live quiz:** `live_sessions, live_session_questions, live_participants, live_answers`
- **Crossword:** `crossword_questions, crosswords, crossword_targets, crossword_participants, crossword_placements, crossword_attempts, crossword_answers`
- **Wordsearch:** `wordsearch_words, wordsearch_puzzles, wordsearch_placements, wordsearch_targets, wordsearch_participants, wordsearch_attempts, wordsearch_found_words`
- **Судалгаа:** `surveys, survey_questions, survey_question_options, survey_targets, survey_responses, survey_answers`
- **OKR / KPI / үнэлгээ:** `okr_cycles, okr_objectives, okr_key_results, okr_checkins, kpi_definitions, kpi_values, performance_evaluations`
- **360°:** `review_competencies, review_cycles, review_subjects, review_assignments, review_answers, review_comments`
- **Цол:** `badge_definitions, badge_tiers, employee_badges, badge_history, user_badge_settings`
- **Feed:** `feed_posts, feed_post_media, feed_reactions, feed_comments, kudos_recipients, feed_polls, feed_poll_options, feed_poll_votes`
- **Файлын сан:** `folders, folder_shares, repository_files`

`org_values` (feed.ts-д байдаг) санаатайгаар оруулаагүй. Төлөвлөгөөгөөр «байгууллагын үнэт зүйл / алсын хараа»-тай хамт Batch 3-т орно.

## Яагаад эхлээд image хийх ёстой вэ
Batch 1-ээс ялгаатай нь энэ batch-ийн хүснэгтүүдэд хүсэлтийн гадна (session-гүй) ажилладаг код хүрдэг. Хуучин image-ээр RLS асаавал:

| Газар | Хуучин image + RLS үед | Batch 2 image |
|---|---|---|
| `src/lib/live-quiz-tick.ts`: бүх байгууллагын нэг setInterval | Асуулт шилжихгүй, тэмцээн гацна (эсвэл зөвхөн tick-ийг эхлүүлсэн байгууллагынх ажиллана) | Session-уудыг `dbSystem`-ээр хайж, session бүрийг `asOrg(organizationId)` дотор боловсруулна |
| `wordsearchEmitter.scheduleBroadcast`: хүсэлтийн дараах setTimeout | Leaderboard хоосон ирнэ | `asOrg(orgId, fn)` |
| `checkBadgesDaily`: layout-ын `after()` | Цол тооцоолохгүй, feed-д зарлахгүй | `asOrg(orgId)` дотор ажиллана |
| `src/instrumentation.ts`: серверийн эхлэлт | Live tick сэргэхгүй | `dbSystem` |

Шинэ image RLS-гүй үед ч зөв ажиллана (`asOrg` / `dbSystem` нь RLS-гүй хүснэгтэд хор хөнөөлгүй). Тиймээс image → (ажиглалт) → SQL гэсэн дараалал аюулгүй. Эсрэг дараалал аюултай.

## ⚠ Анхаарах
- **Batch 1-ийн W6 (24 цагийн лог шалгалт) дууссаны дараа л** эхэлнэ.
- **`DB_ORG_ROUTING=0` нь буцаах арга БИШ:** batch 1 ба 2-ын хүснэгтүүд хоосон харагдана.
- Production ба dev нэг `D:\taskflow` хавтсанд байдаг тул эхлээд **`master`**-ийг checkout хийнэ.
- Шалгах скрипт `scripts/prod-status-check-rm07.sql` хоёр batch-ийг хоёуланг нь харуулна (`batch` багана). Бүхэлдээ `BEGIN … ROLLBACK` дотор ажиллаж, юу ч бичихгүй.

## Үе 0: урьдчилсан нөхцөл (зөвхөн уншина)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | Batch 2-ын merge commit эсвэл түүнээс хойших |
| P0.2 | Batch 1 W6 | `docker compose --env-file .env.production logs --since 24h app \| grep -cE '"level":"error"\|row-level security\|42501'` | **0** |
| P0.3 | Routing | `docker exec taskflow-app sh -c 'echo "routing=${DB_ORG_ROUTING:-on}"; test -n "$DATABASE_URL_APP" && echo app_url=set'` | `routing=on`, `app_url=set` |
| P0.4 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql` | 1-р хэсэг: batch 1 бүгд `t/t/org_isolation`; batch 2 (61 мөр) `f/f/-` ба **`null_org` бүгд 0**. 2-р хэсэг: бүгд `t` |
| P0.5 | Live тэмцээн | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('lobby','active','question_result') group by 1"` | Хоосон байна. Идэвхтэй тэмцээн байвал дуусахыг хүлээнэ (image restart tick-ийг тасалдуулна) |
| P0.6 | Диск | `docker system df`; C: дээрх сул зай | C: ≥ 5 GB |

**`null_org` > 0 бол зогсоно:** тэр мөрүүд RLS асаасны дараа хэнд ч харагдахгүй.

## Үе 1: image
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| I1 | Backup + tag | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1`; `docker tag taskflow-app:latest taskflow-app:pre-rm07-2` | backup.log: БҮГД АМЖИЛТТАЙ |
| I2 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps`: healthy |
| I3 | Техник | `curl -s http://localhost:3000/api/health`; `docker compose --env-file .env.production logs --since 10m app \| grep -E '"level":"error"\|row-level security\|42501\|instrumentation'` | `{"status":"ok"}`; grep хоосон |
| I4 | Smoke (RLS-гүй) | доорх W5-ын жагсаалтаас тест, feed, цол | Хэвийн. Энэ шатанд асуудал гарвал image-ийн буцаалт (доор) |

## Үе 2: SQL
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| W2 | SQL | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch2-rls.sql` | `BEGIN`, 61 NOTICE, `DO`, `COMMIT`. `lock timeout` гарвал бүх өөрчлөлт буцсан тул дахин ажиллуулна |
| W3 | DB төлөв | P0.4-ийн команд | 1-р хэсэг: 77 мөр бүгд `t/t/org_isolation`. 3-р хэсэг: batch тус бүрд **`mismatches` = 0**. 4-р хэсэг: бүгд **0** |
| W4 | Техник | I3-ын команд | grep хоосон |
| W5 | Smoke | доорх жагсаалт | Бүгд OK. Хоосон жагсаалт эсвэл «хадгалж чадсангүй» гарвал SQL-ийг буцаана |
| W6 | Ажиглалт | 2 цаг, дараа нь 24 цагийн дараа W4 (`--since 2h` / `--since 24h`) | Алдаа 0 |

### W5 smoke жагсаалт
Org-admin болон энгийн ажилтан. Хуудас бүр **хоосон биш** харагдаж, нэг бичилт амжилттай болох ёстой:
- **Тест:** `/quiz` жагсаалт, асуултын сан, нэг тест өгөх (attempt хадгалагдана), тайлан.
- **Live тэмцээн:** хоёр хэрэглэгчээр (host + оролцогч) лобби үүсгэж эхлүүлнэ. Асуулт **цагаараа шилжиж** (tick), үр дүн, leaderboard, `session_finished` ирэх ёстой. Энэ бол хамгийн чухал шалгалт.
- **Crossword / Wordsearch:** нэгийг нээж хэдэн үг олно. Wordsearch-д **leaderboard 1–2 секундын дараа шинэчлэгдэх** ёстой (broadcast).
- **Судалгаа:** жагсаалт, нэг судалгаа бөглөх, тайлан.
- **OKR / KPI / Гүйцэтгэлийн үнэлгээ / 360°:** жагсаалтууд хоосон биш байна; нэг check-in эсвэл KPI утга оруулна.
- **Цол:** `/badges` болон профайлын цол. Дараагийн өдрийн эхний хандалтаар `checkBadgesDaily` ажиллахад логт `[badges-auto] … failed` гарахгүй байх ёстой.
- **Feed:** пост, reaction, коммент, санал асуулга.
- **Файлын сан:** хавтас, файл жагсаах, файл татах.
- **Super-admin:** `?org=`-оор нэг байгууллагын тест, feed (owner pool, өөрчлөгдөхгүй байх ёстой).

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0.1–P0.6 | 2026-12-09 | `master` `edd20ce`. Batch 1 W6: хэрэглээнд ороогүй тул 24 цаг хүлээхгүй (хэрэглэгчийн шийдвэр); 07:40-өөс хойш логт алдаа 0. `routing=on`, `app_url=set`. Batch 1: 16 × `t/t/org_isolation`, mismatches 0 (726). Batch 2: 61 × `f/f/-`, `null_org` бүгд 0, эрх бүгд `t`; өгөгдөл бараг бүгд «Автотээврийн үндэсний төв»-д (60 063 мөр; TaskFlow Demo-д зөвхөн цолын тодорхойлолт). `live_sessions` lobby 2: Автотээвр, 2026-08-ын хуучин, `scheduled_start_at` NULL, хор хөнөөлгүй. C: 4.6 GB сул байсан; `builder prune` (3.0 GB) + `image prune` (0.6 GB) хийсэн. Docker vhdx өөрөө багасдаггүй тул host дээр 4.7 GB хэвээр, гэхдээ чөлөөлөгдсөн зайг build vhdx дотор дахин ашиглана |
| I1–I3 image | 2026-12-09 11:47–11:55 | ✅ backup `taskflow_20261209_1147.dump` (3958 KB) + uploads, БҮГД АМЖИЛТТАЙ. `pre-rm07-2` = `2e08c39c`. Build 212 с (Better-Auth-ийн secret/baseURL WARN болон `/quiz` dynamic-server мөрүүд build үед хэвийн), `taskflow-app` healthy. `{"status":"ok"}`; логт зөвхөн `[live-quiz-tick] starting` (instrumentation-ийн `dbSystem` зам 2 хуучин лоббиг олсон) |
| I4 smoke | — | W5-д нэгтгэсэн (RLS-гүй үеийн smoke-ыг тусад нь хийгээгүй) |
| W1 Backup | 2026-12-09 11:55 | ✅ `taskflow_20261209_1155.dump` (3958 KB) + uploads, БҮГД АМЖИЛТТАЙ |
| W2 SQL | 2026-12-09 ~11:56 | ✅ `BEGIN` / 61 NOTICE / `DO` / `COMMIT` |
| W3 DB төлөв | 2026-12-09 | ✅ 77 × `t/t/org_isolation`; mismatches: batch 1 → 0 (726), batch 2 → 0 (60 063 = 60 063); org-гүй үед 77 бүгд 0; W4-ийн лог (10 мин) хоосон. **Batch 2 production-д асаалттай** |
| W4–W5 | 2026-12-09 | ✅ W4 лог хоосон. W5: хэрэглэгч smoke хийсэн (live тэмцээн, wordsearch, тест, feed, цол / OKR / 360°, super-admin), бүгд хэвийн. Лог (`--since 30m`, `--since 24h` = шинэ контейнер асснаас хойш): error / RLS / `badges-auto` бүгд хоосон |
| W6 2 ц / 24 ц | | |

---

## Буцаах
Буцаах командуудыг ажиллуулах алхмуудтай хамт бүү хуулаарай. Зөвхөн асуудал гарсан үед энэ хэсгийг нээж ашиглана.

**SQL (секундэд, image болон env өөрчлөхгүй, batch 1-ийг хөндөхгүй):**
```bash
MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch2-rls-rollback.sql
```
Шалгуур: P0.4-ийн командаар batch 2-ын 61 мөр `f/f/-` болсон байна. Апп-ыг restart хийх шаардлагагүй, batch 2 image RLS-гүй үед ч зөв ажиллана.

**Image (зөвхөн I-шатанд, SQL-ээс ӨМНӨ асуудал гарвал):** `docker tag taskflow-app:pre-rm07-2 taskflow-app:latest && docker compose --env-file .env.production up -d`. ⚠ Batch 2-ын SQL аль хэдийн ажилласан бол **эхлээд** SQL-ийг буцаана: хуучин image + RLS хослол live tick-ийг гацаана.
