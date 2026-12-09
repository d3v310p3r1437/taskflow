# Production: RM-07 Batch 3a — 20 хүснэгтэд RLS (зөвхөн SQL)

**Эх сурвалж:** PR #29, merge commit `78f27fc`. `DEPLOYMENT.md` «RLS 3-р шат», D-52.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй: команд бэлдэж, гаралтыг хянаж, дараагийн алхмыг зөвшөөрнө, доорх «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** зөвхөн SQL — `docs/improvement/migrations/rm07-batch3a-rls.sql`. Image, env өөрчлөгдөхгүй. Downtime байхгүй; 20 хүснэгтэд түр ACCESS EXCLUSIVE түгжээ (миллисекунд).

| Бүлэг | Хүснэгт | Policy |
|---|---|---|
| Чат | `conversations`, `message_attachments`, `message_reactions` | `organization_id` |
| Албан бичиг | `letter_recipients`, `letter_attachments`, `letter_replies` | `organization_id` |
| Хүсэлт | `service_requests`, `service_request_attachments` | `organization_id` |
| Өдрийн мэдээлэл | `org_vision`, `safety_briefings`, `briefing_acknowledgments`, `org_values` | `organization_id` |
| Амралтын дүрэм | `leave_overlap_rules`, `leave_conflict_pairs` | `organization_id` |
| Хүүхэд хүснэгт | `conversation_members` → conversations; `announcement_targets/reads/reactions` → announcements; `task_actions` → tasks; `user_org_units` → org_units (+ бичихэд хэрэглэгчийн org) | эцэг мөрөөр (`EXISTS`) |

## Яагаад image шинэчлэх шаардлагагүй
- Production-д Batch 2-ын image ажиллаж байна (routing асаалттай, timer-ууд `asOrg`/`dbSystem`).
- Энэ branch-ийн runtime код өөрчлөгдөөгүй: drizzle schema-д policy тунхагласан (`orgIsolation()` / `viaParent()`) — runtime-д нөлөөгүй; бусад нь тест, скрипт, баримт.
- Хүсэлтийн гаднах код эдгээр хүснэгтэд хүрдэггүй (`tests/unit/rls-outside-request.test.ts`); чатын SSE stream зөвхөн in-memory emitter ашигладаг. Super-admin owner pool-оор явна.
- Image-ийг дараагийн ердийн deploy-оор `master` болгоход хангалттай.

## ⚠ Анхаарах
- **`user_org_units`** нь ажилтны нэгж/албан тушаалын холбоос — ажилтны жагсаалт, нэгжийн гишүүд, хурлын албан тушаал → хүн snapshot, зарлалын хүрээ зэрэг олон газар уншигдана. Smoke-д заавал шалгана.
- Batch 3a-ийн дараа ч `DB_ORG_ROUTING=0` нь буцаах арга **биш** — эхлээд rollback SQL.
- Production ба dev нэг хавтас `D:\taskflow` — эхлээд **`master`** checkout.
- Шалгах скрипт owner-оор ажиллаж `SET LOCAL ROLE taskflow_app`-аар апп-ын харахыг дуурайна; бүхэлдээ `BEGIN … ROLLBACK` — юу ч бичихгүй. Хүүхэд хүснэгтийн байгууллагыг эцэг мөрөөс тооцно (`org_expr`).

## Үе 0 — урьдчилсан нөхцөл (зөвхөн уншина)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | Batch 3a-ийн merge commit эсвэл түүнээс хойш |
| P0.2 | Routing | `docker exec taskflow-app sh -c 'echo "routing=${DB_ORG_ROUTING:-on}"; test -n "$DATABASE_URL_APP" && echo app_url=set'` | `routing=on`, `app_url=set` |
| P0.3 | Лог | `docker compose --env-file .env.production logs --since 2h app \| grep -cE "row-level security\|42501"` | **0** |
| P0.4 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql` | 1-р хэсэг: batch 1, 2 — `t/t/org_isolation`; batch `3a` — 20 мөр `f/f/-`, **`null_org` бүгд 0**; 1b: **0**; 2-р хэсэг бүгд `t` |
| P0.5 | Дискний зай | C: дээрх сул зай | ≥ 3 GB (backup ~4 MB) |

**`null_org` > 0 бол зогсоно** (`3a`-д энэ нь эцэг мөргүй хүүхэд мөр эсвэл org-гүй мөр — RLS-ийн дараа хэнд ч харагдахгүй). Эхлээд мөрүүдийг шалгана.
**1b > 0 бол зогсоно:** хэрэглэгч нь өөр байгууллагын нэгжид холбогдсон мөр — RLS-ийн дараа уншигдах боловч тэр мөрийг хөндөх update (`is_primary` солих гэх мэт) WITH CHECK-ээр унана. Эхлээд засна.

## Үе 1 — цонх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | `tail -3 backups/backup.log` — БҮГД АМЖИЛТТАЙ |
| W2 | SQL | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch3a-rls.sql` | `BEGIN`, `DO`, `DO`, `ALTER TABLE` ×2, `DROP POLICY`, `CREATE POLICY`, `COMMIT`. «does not exist, skipping» NOTICE хэвийн. `lock timeout` → бүгд буцсан, дахин ажиллуулна |
| W3 | DB төлөв | P0.4-ийн команд | 1: бүх batch `t/t/org_isolation`; 3: batch бүрт **`mismatches` = 0**; 4: бүгд **0** |
| W4 | Техник | `curl -s http://localhost:3000/api/health`; `docker compose --env-file .env.production logs --since 10m app \| grep -E '"level":"error"\|row-level security\|42501\|permission denied'` | `{"status":"ok"}`; grep **хоосон** |
| W5 | Smoke (хэрэглэгч) | доорх жагсаалт | бүгд OK. Хоосон жагсаалт / «хадгалж чадсангүй» → **Буцаах** (тусад нь өгнө) |
| W6 | Ажиглалт | 2 цагийн дараа W4-ийн grep `--since 2h` | алдаа 0 |

### W5 smoke жагсаалт
Org-admin (өгөгдөлтэй байгууллага — «Автотээврийн үндэсний төв» эсвэл «TaskFlow Demo»):
- **Ажилтан / бүтэц (`user_org_units`):** `/users` эсвэл ХН-ийн ажилтны жагсаалтад нэгж, албан тушаал харагдах; `/units` модонд нэгжийн гишүүд; нэг ажилтны нэгжийг засаад буцаах.
- **Чат:** чат нээх — харилцан ярианы жагсаалт хоосон биш; мессеж илгээх, reaction, файл хавсаргах.
- **Албан бичиг:** `/letters` жагсаалт, нэг бичиг нээх (хүлээн авагч, хавсралт, хариу).
- **Хүсэлт:** `/requests` жагсаалт; шинэ хүсэлт үүсгэх (хавсралттай).
- **Dashboard:** алсын хараа / эрхэм зорилго, аюулгүй ажиллагааны зааварчилгаа, «танилцсан» товч.
- **Feed:** пост бичих цонхонд байгууллагын үнэт зүйлс сонгогдох.
- **Амралт:** нэгжийн давхцлын дүрэм / хамт амрах боломжгүй хосууд (амралтын тохиргоо).
- **Зарлал:** зарлал нээх (уншсан тэмдэглэгдэх), reaction; нэгжид чиглэсэн зарлал зөв хүнд харагдах.
- **Даалгавар:** даалгаврын түүх (үйлдлүүд) харагдах; нэг үйлдэл хийх.

Энгийн ажилтан: dashboard (зааварчилгаа + танилцах), чат, өөрт ирсэн зарлал/бичиг.
Super-admin: `?org=`-оор ажилтны жагсаалт, бүтэц (owner pool — өөрчлөгдөхгүй).

## Буцаах
Буцаах командыг цонхны үеэр **тусад нь** өгнө (бусад алхмын хамт хуулахаас сэргийлж). Файл: `docs/improvement/migrations/rm07-batch3a-rls-rollback.sql` (секундэд, image/env өөрчлөхгүй, өгөгдөл хөндөхгүй; batch 1, 2-т хүрэхгүй). Шалгуур: P0.4 → batch `3a` бүгд `f/f/-`.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0.1–P0.5 | 2026-12-09 | `78f27fc`, routing=on, app_url=set, лог 0; batch 1/2 `t/t/org_isolation`, 3a 20 мөр `f/f/-`, `null_org` бүгд 0, 1b = 0, эрх бүгд `t` |
| W1 Backup | 2026-12-09 22:06 | `taskflow_20261209_2206.dump` (4013 KB) + uploads — БҮГД АМЖИЛТТАЙ |
| W2 SQL | 2026-12-09 | `BEGIN` … `COMMIT`, «does not exist, skipping» NOTICE-ууд хэвийн |
| W3 DB төлөв | 2026-12-09 | 97 хүснэгт `t/t/org_isolation`; зөрүү 0 (batch 1: 726, 2: 60 145, 3a: 174); org-гүй үед бүгд 0; 1b = 0 |
| W4 Техник | 2026-12-09 | хэвийн |
| W5 Smoke | 2026-12-09 | бүгд OK (хэрэглэгч) |
| W6 2 ц | | |

Дараа нь: `PROGRESS.md`, `DEPLOYMENT.md`-д «Batch 3a production-д хэрэгжсэн (огноо)»; Batch 3b (users, organizations, sessions, accounts, role_permissions).
