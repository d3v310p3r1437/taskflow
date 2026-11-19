# Production-д хэрэгжүүлэх алхмуудын шалгах хуудас

Зорилго: сайжруулалтын ажлаас production-д хийх ёстой бүх алхмыг эхнээс нь нэг бүрчлэн **хэрэглэгчээр шалгуулж** тэмдэглэх. Юу ч таамаглахгүй — төлөв бүр нотолгоотой (шалгах командын гаралт эсвэл хэрэглэгчийн баталгаа).
Гүйцэтгэгч: хэрэглэгч (эсвэл серверийн админ). Claude production-д хүрэхгүй (PLAN §1, зарчим 2) — командыг бэлдэж, гаралтыг хянаж, энэ хуудсыг шинэчилнэ.
Дэлгэрэнгүй заавар: `DEPLOYMENT.md` («Сайжруулалтын 3-р үе шат», «4-р үе шат»).

Төлөв: **Шалгаагүй** · **Хийгдсэн** (нотолгоотой) · **Хийгдээгүй** · **Хамаарахгүй**

## Шалгах аргууд
- **DB-ийн төлөв (нэг дор, зөвхөн уншина):**
  `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -A -F ' | ' < scripts/prod-status-check.sql`
  — C4–C7, D3, D4-ийн мөрүүдэд «ТИЙМ/ҮГҮЙ», тоо гарна. Нууц үг, имэйл гарахгүй.
- **Серверийн төлөв:** доорх «Шалгах» баганын командууд (host дээр).

## A. Одоогийн байдал
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| A1 | Production-д ажиллаж буй кодын хувилбар | серверийн кодын хавтаст `git log -1 --oneline`; `docker inspect taskflow-app --format '{{.Created}}'` | Хийгдсэн (шалгав) | `taskflow-app` контейнер 2026-09-15 үүссэн → тухайн өдрийн код (≈ `7095e19`, сайжруулалтаас өмнө). Энэ машины checkout = dev repo (HEAD 6722884) тул `git log` ажиллаж буй кодыг харуулахгүй |
| A2 | Сүүлийн backup | `backups/` хавтасны хамгийн сүүлийн файл, огноо | Хийгдсэн (шалгав) | `backups/`: хамгийн сүүлийнх 2026-11-17 23:18 (dump 3845 KB + 2 volume), 23:15-д бас нэг; `backup.log` — БҮГД АМЖИЛТТАЙ |

## B. 0–2-р үе шат (аюулгүй байдлын үлдэгдэл)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| B1 | Production DB нууц үг солих (өмнө git-д байсан, D-05) | хэрэглэгч батална (`.env.production`-ийн `POSTGRES_PASSWORD` 2026-11-11-ээс хойш солигдсон эсэх) | Хийгдээгүй | хэрэглэгч 2026-11-19: «солиогүй байхаа» — git түүхэнд байсан нууц үг хүчинтэй хэвээр байх магадлалтай |
| B2 | Түүхийн backup bundle устгах эсэх (`D:\taskflow-history-backup-2026-11-11.bundle` — хуучин нууц үгтэй) | `Test-Path D:\taskflow-history-backup-2026-11-11.bundle` | Хийгдээгүй | хэрэглэгч 2026-11-19: файл байгаа (хуучин нууц үгтэй түүх) |

## C. 3-р үе шат (`DEPLOYMENT.md` «Сайжруулалтын 3-р үе шат», 9 алхам)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| C1 | Backup | A2 | Хийгдээгүй | 3-р үе шатны алхам хийгдээгүй (доорх) |
| C2 | `rbac-integrity.ts` dry-run | ул мөргүй — дахин ажиллуулахад хор хөнөөлгүй | Хийгдсэн (2026-11-19) | P1.1: давхар мөр 0/0, өөр байгууллагын оноолт 0, `org_unit_id` утгатай 0 (баганыг хасахад аюулгүй), platform эрхтэй org дүр 0. org-admin дүрд дутуу анхдагч эрх: 2 байгууллага — шинэ каталогийн түлхүүрүүд + нэг байгууллагад `feed:moderate`, `files:manage`, `positions:delete`, `values:manage` (P1.2-оор sync юу нэмэхийг шалгана) |
| C3 | 3-р үе шатны кодыг deploy | `curl -sI http://localhost:3000/login \| Хийгдээгүй | `curl -sI /login` — `Content-Security-Policy` header алга; контейнер 09-15-ны код | |
| C4 | `phase3-rbac.sql` + `backfill-permissions.ts` | status-check C4a–c | Хийгдээгүй | prod-status-check 2026-11-19: org_unit_id багана байна, 2 UNIQUE алга |
| C5 | `taskflow_app` role + grant | status-check C5 | Хийгдээгүй | prod-status-check 2026-11-19: `taskflow_app` role алга |
| C6 | `phase3-rls.sql` | status-check C6 (7 хүснэгт) | Хийгдээгүй | prod-status-check 2026-11-19: 7 хүснэгт rls=false, force=false, policy=0 |
| C7 | `.env.production`-д `DATABASE_URL_APP` | status-check C7 (`taskflow_app` холболт) + `docker compose logs app \| Хийгдээгүй | prod-status-check 2026-11-19: холболт зөвхөн `taskflow` | |
| C8 | Холболт `taskflow_app`-аар явж байгаа | C7 | Хийгдээгүй | C7 |
| C9 | Build cache цэвэрлэх, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` солих | хэрэглэгч батална | Хийгдээгүй | хэрэглэгч 2026-11-19: түлхүүр солигдоогүй, build cache цэвэрлээгүй |
| C10 | CSP ажиглалт (D-25, 1–2 долоо хоног) — C3-ын дараа | хэрэглэгч батална (report-only зөрчлийн лог) | Хамаарахгүй (одоохондоо) | C3 хийгдээгүй тул CSP байхгүй |

## D. 4-р үе шат (`DEPLOYMENT.md` «Сайжруулалтын 4-р үе шат»)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| D1 | Backup | A2 | Шалгаагүй | |
| D2a | `rbac-catalog-sync.ts` dry-run | ул мөргүй | Хийгдсэн (2026-11-19) | P1.2: шинэ эрх 18, тайлбар 3, шинэ дүр «Ажилтан» ×2 (хэнд ч оноогдоогүй), 31 дүрд 94 мөр, хасах эрх 4 (meetings:list/create/update, users:delete — шинэ кодод ашиглагдахгүй). Шийдвэр (хэрэглэгч 2026-11-19): org-admin-ийн анхдагч 5 эрх нэмэгдэнэ (зориуд хасаагүй); «Ажилчид болон хүүхэд харах» дүрээс `announcement:manage:unit`-ийг W6b-д хасна |
| D2b | `email-normalize.ts` dry-run | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2c | `hr-009-hunii-oron-tur.ts` dry-run (2026-11-17-нд ажиллуулсан гэсэн тэмдэглэл байсан — **тодруулах**) | хэрэглэгч батална | Хийгдсэн (батлагдсан) | D3b (backup 23:15/23:18 → dry-run → SQL) |
| D2d | `leave-entitlement-4.4.ts`, `holidays-4.4.ts` dry-run | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2e | `meeting-scores-4.5.ts` dry-run | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2f | `kpi-4.6.ts`, `review360-4.6.ts`, `badges-4.6.ts` dry-run | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2g | `quiz-games-4.7.ts` dry-run (3-р хэсэг: хаагдах шинэ ажилтан → урьдчилан мэдэгдэх) | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2h | `communication-4.8.ts` dry-run | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D2i | Захидлын урт, ажлаас гарах sweep-ийн тоо (SQL, DEPLOYMENT 4-р үе шат 2-р алхам) | ул мөргүй | Хамаарахгүй | ул мөргүй dry-run — хэрэгжүүлэх үед дахин ажиллуулна |
| D3a | `phase4-auth.sql` | status-check D3 users.* + имэйл үлдэгдэл | Хийгдээгүй | prod-status-check 2026-11-19: users.failed_login_count/locked_until алга, том үсэгтэй имэйл 8 |
| D3b | `phase4-hr.sql` (2026-11-17-нд хэрэгжсэн гэсэн тэмдэглэл байсан — **тодруулах**) | status-check D3 phase4-hr үлдэгдэл (0 = хийгдсэн эсвэл хийх зүйлгүй) | Хийгдсэн (батлагдсан) | hunii_oron_tur ажилтны үндсэн `user_org_units` мөр 2026-11-17 15:18:21 UTC (= 23:18:21 UB) үүссэн — backup 23:18:18-ийн дараа; HR-009 үлдэгдэл 0 |
| D3c | `phase4-leave-schedule.sql` | status-check D3 organizations/monthly_schedules/schedule_entries + Наадам 07-10 | Хийгдээгүй | prod-status-check 2026-11-19: leave_min_gap_months / monthly_schedules.status / snap_* алга; «Их дэлхийн гэгээрэл» 9 мөр. 07-10-ны ганц мөрийг нэг байгууллага 2026-07-23-нд гараар оруулсан (migration биш) |
| D3d | `phase4-meetings.sql` | status-check D3 meetings | Хийгдээгүй | prod-status-check 2026-11-19: meetings.deleted_at алга |
| D3e | `phase4-evaluation.sql` | status-check D3 performance_evaluations | Хийгдээгүй | prod-status-check 2026-11-19: reference_snapshot алга |
| D3f | `phase4-quiz.sql` | status-check D3 quiz_* | Хийгдээгүй | prod-status-check 2026-11-19: points_possible / audience_selection алга |
| D3g | `phase4-communication.sql` | status-check D3 announcement_targets | Хийгдээгүй | prod-status-check 2026-11-19: include_subunits алга |
| D4 | `backfill-permissions.ts` (апп асахаас өмнө) | status-check D4 | Хийгдээгүй | prod-status-check 2026-11-19: 6 шинэ түлхүүр бүгд алга |
| D5 | 4-р үе шатны кодыг deploy | A1 (commit нь 4-р үе шатны merge-ээс хойш) | Хийгдээгүй | A1 |
| D6 | Deploy-ийн дараах шалгалт (DEPLOYMENT 6-р алхам) | хэрэглэгч батална | Шалгаагүй | |
| D7 | ХН: билгийн тооллын баярыг оруулах (жил бүр) | «Баярын өдрүүд» хуудас | Шалгаагүй | |

## Дүгнэлт (2026-11-19, prod-status-check + серверийн шалгалт)
- Production 2026-09-15-ны кодоор ажиллаж байна — сайжруулалтын 3, 4-р үе шатны **код ч, DB өөрчлөлт ч хэрэгжээгүй**.
- Үл хамаарах нэг зүйл: `phase4-hr.sql` (HR-009) 2026-11-17 23:18 (UB)-д хэрэгжсэн — батлагдсан (мөрийн created_at).
- Хийгдсэн: backup (11-17), phase4-hr.sql. Хийгдээгүй: B1 (нууц үг), B2 (bundle), C9 (түлхүүр), C3–C8, D3a, D3c–D5. Deploy-ийн дараа: D6, D7.
- Бүх мөр шалгагдсан (2026-11-19). Дараагийнх: 3 + 4-р үе шатыг нэг цонхонд хэрэгжүүлэх нэгдсэн дараалал.

## Тэмдэглэл
- Хэрэгжүүлэх нэгдсэн дараалал: `PRODUCTION_ROLLOUT.md` (3 + 4-р үе шат нэг цонхонд). Апп зогссон үед бүх SQL-ийг ажиллуулж, дараа нь шинэ кодыг асаана.
- Аливаа алхмыг хийхийн өмнө шинэ backup.
