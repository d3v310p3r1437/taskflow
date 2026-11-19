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
| A1 | Production-д ажиллаж буй кодын хувилбар | серверийн кодын хавтаст `git log -1 --oneline`; `docker inspect taskflow-app --format '{{.Created}}'` | Шалгаагүй | |
| A2 | Сүүлийн backup | `backups/` хавтасны хамгийн сүүлийн файл, огноо | Шалгаагүй | |

## B. 0–2-р үе шат (аюулгүй байдлын үлдэгдэл)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| B1 | Production DB нууц үг солих (өмнө git-д байсан, D-05) | хэрэглэгч батална (`.env.production`-ийн `POSTGRES_PASSWORD` 2026-11-11-ээс хойш солигдсон эсэх) | Шалгаагүй | |
| B2 | Түүхийн backup bundle устгах эсэх (`D:\taskflow-history-backup-2026-11-11.bundle` — хуучин нууц үгтэй) | `Test-Path D:\taskflow-history-backup-2026-11-11.bundle` | Шалгаагүй | |

## C. 3-р үе шат (`DEPLOYMENT.md` «Сайжруулалтын 3-р үе шат», 9 алхам)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| C1 | Backup | A2 | Шалгаагүй | |
| C2 | `rbac-integrity.ts` dry-run | ул мөргүй — дахин ажиллуулахад хор хөнөөлгүй | Шалгаагүй | |
| C3 | 3-р үе шатны кодыг deploy | `curl -sI http://localhost:3000/login \| findstr /i "content-security-policy"` — мөр гарвал 3-р үе шатны код | Шалгаагүй | |
| C4 | `phase3-rbac.sql` + `backfill-permissions.ts` | status-check C4a–c | Шалгаагүй | |
| C5 | `taskflow_app` role + grant | status-check C5 | Шалгаагүй | |
| C6 | `phase3-rls.sql` | status-check C6 (7 хүснэгт) | Шалгаагүй | |
| C7 | `.env.production`-д `DATABASE_URL_APP` | status-check C7 (`taskflow_app` холболт) + `docker compose logs app \| findstr DATABASE_URL_APP` | Шалгаагүй | |
| C8 | Холболт `taskflow_app`-аар явж байгаа | C7 | Шалгаагүй | |
| C9 | Build cache цэвэрлэх, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` солих | хэрэглэгч батална | Шалгаагүй | |
| C10 | CSP ажиглалт (D-25, 1–2 долоо хоног) — C3-ын дараа | хэрэглэгч батална (report-only зөрчлийн лог) | Шалгаагүй | |

## D. 4-р үе шат (`DEPLOYMENT.md` «Сайжруулалтын 4-р үе шат»)
| # | Алхам | Шалгах | Төлөв | Нотолгоо |
|---|---|---|---|---|
| D1 | Backup | A2 | Шалгаагүй | |
| D2a | `rbac-catalog-sync.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2b | `email-normalize.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2c | `hr-009-hunii-oron-tur.ts` dry-run (2026-11-17-нд ажиллуулсан гэсэн тэмдэглэл байсан — **тодруулах**) | хэрэглэгч батална | Шалгаагүй | |
| D2d | `leave-entitlement-4.4.ts`, `holidays-4.4.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2e | `meeting-scores-4.5.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2f | `kpi-4.6.ts`, `review360-4.6.ts`, `badges-4.6.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2g | `quiz-games-4.7.ts` dry-run (3-р хэсэг: хаагдах шинэ ажилтан → урьдчилан мэдэгдэх) | ул мөргүй | Шалгаагүй | |
| D2h | `communication-4.8.ts` dry-run | ул мөргүй | Шалгаагүй | |
| D2i | Захидлын урт, ажлаас гарах sweep-ийн тоо (SQL, DEPLOYMENT 4-р үе шат 2-р алхам) | ул мөргүй | Шалгаагүй | |
| D3a | `phase4-auth.sql` | status-check D3 users.* + имэйл үлдэгдэл | Шалгаагүй | |
| D3b | `phase4-hr.sql` (2026-11-17-нд хэрэгжсэн гэсэн тэмдэглэл байсан — **тодруулах**) | status-check D3 phase4-hr үлдэгдэл (0 = хийгдсэн эсвэл хийх зүйлгүй) | Шалгаагүй | |
| D3c | `phase4-leave-schedule.sql` | status-check D3 organizations/monthly_schedules/schedule_entries + Наадам 07-10 | Шалгаагүй | |
| D3d | `phase4-meetings.sql` | status-check D3 meetings | Шалгаагүй | |
| D3e | `phase4-evaluation.sql` | status-check D3 performance_evaluations | Шалгаагүй | |
| D3f | `phase4-quiz.sql` | status-check D3 quiz_* | Шалгаагүй | |
| D3g | `phase4-communication.sql` | status-check D3 announcement_targets | Шалгаагүй | |
| D4 | `backfill-permissions.ts` (апп асахаас өмнө) | status-check D4 | Шалгаагүй | |
| D5 | 4-р үе шатны кодыг deploy | A1 (commit нь 4-р үе шатны merge-ээс хойш) | Шалгаагүй | |
| D6 | Deploy-ийн дараах шалгалт (DEPLOYMENT 6-р алхам) | хэрэглэгч батална | Шалгаагүй | |
| D7 | ХН: билгийн тооллын баярыг оруулах (жил бүр) | «Баярын өдрүүд» хуудас | Шалгаагүй | |

## Тэмдэглэл
- Дараалал чухал: C (3-р үе шат) → D (4-р үе шат). 4-р үе шатны SQL нь кодыг асаахаас **өмнө**, 3-р үе шатны RBAC SQL нь кодын **дараа** (DEPLOYMENT-ийг үз).
- Аливаа алхмыг хийхийн өмнө шинэ backup.
