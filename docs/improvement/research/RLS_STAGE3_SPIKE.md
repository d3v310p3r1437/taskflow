# RM-07 — RLS 3-р шат: spike-ийн тайлан

Огноо: 2026-12-03. Branch `spike/rm-07-org-routing` (master `3d23e88`+). Код env flag-ийн ард (`DB_ORG_ROUTING=1`), анхдагчаар унтраалттай. **Production-д өөрчлөлт хийгээгүй**; dev DB-ийн туршилтыг буцаасан (`db:push` «No changes»).

## 1. Асуудлын хэмжээ
| | Тоо |
|---|---|
| Хүснэгт | 128 |
| `organization_id`-тай | 116 |
| RLS-тэй (1–2-р шат) | 24 (+ auth баганын эрх) |
| **RLS-гүй org хүснэгт** | **93** |
| Тэдгээрт хандах query | **1 594, 123 файлд** (`users` 251, `org_units` 93, `positions` 56, quiz/live ~250, tasks 32 …) |
| `organization_id`-гүй хүснэгт (хүүхэд/глобал) | 12 |

Одоогийн арга (`withOrg(orgId, tx => …)`-ийг дуудлага бүрт) 8b-д ХН-ийн 16 хүснэгтэд 38 файлыг өөрчилсөн; 93 хүснэгтэд энэ нь сар орчмын ажил + транзакц урт хугацаанд холболт барих эрсдэл.

## 2. Туршсан шийдэл — org бүрийн холболтын pool
- `db` нь хүсэлтийн байгууллагаар **pool сонгодог routing client** (`src/db/org-routing.ts`): org бүрт lazy pool, холболт нээгдэхдээ `app.org_id`-ийг **startup параметрээр** авна (postgres-js `connection`). Одоогийн RLS policy (`organization_id = current_setting('app.org_id')`) өөрчлөлтгүй ажиллана.
- Org-ийг хүсэлтийн session-оос (React `cache`, хүсэлт тутам 1 удаа: Better-Auth session + `users`-ээс owner pool-оор) тодорхойлно. Session-гүй дуудлага (нэвтрэх хуудас, Better-Auth hook) — org-гүй pool (өнөөгийнхтэй ижил: RLS хүснэгт юу ч харахгүй).
- Транзакцгүй тул зэрэг query (layout-ийн `Promise.all`) болон SSE холболт барихгүй. `withOrg` хэвээр ажиллана (транзакц доторх `set_config(…, true)` давуу).

## 3. Үр дүн
| Туршилт | Үр дүн |
|---|---|
| Startup параметр → RLS (dev, шууд postgres) | ✅ org бүр зөвхөн өөрийнхийг (162 / 50 мэдэгдэл); транзакцгүй 4 зэрэг query; өөр org-д insert → RLS татгалзсан; org-гүй холболт 0 мөр (fail-closed) |
| Guard e2e, routing асаалттай, RLS өөрчлөлтгүй | ✅ **80/80**. Session-гүй fallback 94 (Better-Auth before/after hook, нээлттэй хуудас — бүгд RLS-гүй `users`) |
| Анхны хувилбар | ❌ нэвтрэлт гацсан — **deadlock**: `getSessionOrgId` → `getUserOrgId` → routed `db` → resolver → ижил дуусаагүй cache promise. Засвар: resolver routed `db`-г огт ашиглахгүй (owner pool) |
| + dev DB-д **12 хүснэгтэд RLS** (org_units, positions, tasks, meetings ×3, shift_types, schedule_entries, monthly_schedules, announcements, feed_posts, quizzes) — **кодын өөрчлөлтгүй** | 1-р ажиллалт 62 давсан / 6 унасан (ачаалалтай машин, 23.8 мин, бүгд 5 с-ийн хүлээлт); унасныг давтахад 4 нь давсан; үлдсэн 2 (MEET-001 даатгал, хүсэлтийн уншсан төлөв) **дангаараа 11/11 давсан**. Серверийн логт RLS-ийн алдаа (`row-level security`, `permission denied`) **0** |

Дүгнэлт: механизм ажиллаж байна; 12 хүснэгтийг call site хөндөхгүйгээр RLS-д оруулж чадлаа. Эцсийн баталгааг idle машин эсвэл CI дээрх бүтэн ажиллалтаар (бүх 93 хүснэгт) авах шаардлагатай — энэ машин production-тэй зэрэг ачаалалтай байхад flaky ялгах боломж хязгаарлагдмал.

## 4. Холболт
- Production: `max_connections` 100, одоо ашиглагдаж буй 2 (хэмжсэн 2026-12-03). Org-ийн тоо 2 (зорилт ~10).
- Шинэ загвар: org-гүй app pool 20 + org тутам ≤5 (`DB_ORG_POOL_MAX`, сул холболт 30 с-д хаагдана) + owner 10 + migration 1 → 10 org-д дээд тал нь 81. Org-ийн pool max-ийг 3–5-аар тохируулах; 10-аас олон org бол PgBouncer эсвэл max_connections-ийг дахин харах.
- Хүсэлт тутам нэмэлт 1 query (`users`-ээс org, React cache) — `requireSession` аль хэдийн хийдэг шалгалттай давхардана; нэгтгэж болно.

## 5. Эрсдэл / нээлттэй асуулт
1. **Super-admin** (org-гүй, бүх org-ийг харна): одоо `withOrgOrSystem` → `dbSystem`. Routing-д org null → org-гүй pool = RLS хүснэгтэд юу ч харахгүй. Super-admin-ийн бүх замыг тодорхой `dbSystem` руу (static guard-аар).
2. **Хүсэлтийн гаднах ажил** (in-process timer: live quiz tick, wordsearch emitter; lazy check-ууд хүсэлт дотор) — timer-ууд хүсэлтийн context-гүй → fallback. Тэдгээрт org-ийг тодорхой дамжуулах (`withOrg`/шинэ `asOrg(orgId, fn)`).
3. **Session-гүй fallback-ыг fail-closed болгох**: одоо fallback = org-гүй pool (RLS хүснэгт хоосон, бусад нээлттэй). 93 хүснэгт RLS-д орсны дараа энэ нь аюулгүй болно; нэвтрэлтийн өмнөх замууд (`users`) `dbSystem`-ээр.
4. **12 хүүхэд хүснэгт** (`organization_id`-гүй): эцэг хүснэгтээр (`EXISTS`) policy эсвэл одоогийн апп шүүлт.
5. **Тест**: `rls-tables.ts`, `rls-access.test.ts`, `rls-db.test.ts`-ийг шинэ загварт тохируулах; e2e-ийн DB туслахууд superuser (RLS нөлөөлөхгүй).
6. `withOrg` ба routing хоёр зэрэг байх хугацаанд нэг request-д өөр org-ийн `withOrg` (super-admin bulk) нь routing-ийн session org-ийг давна — одоогийн `setTxOrg` загвар хэвээр.

## 6. Санал болгож буй хэрэгжүүлэлт (зөвшөөрлийн дараа)
| Алхам | Агуулга | Хэмжээ |
|---|---|---|
| 0 | Routing client-ийг цэвэрлэж (stack log хасах, resolver-ийг `requireSession`-тэй нэгтгэх), анхдагч **асаалттай** болгох; super-admin / timer замуудыг `dbSystem`/`asOrg`-руу; static guard | 1–1½ өдөр |
| 1 | RLS SQL багц 1: org_units, positions, tasks, meetings, хуваарь, зарлал, feed (≈20 хүснэгт) + `rls-tables.ts` + DB тест; production-д: image → SQL (8b-ийн дараалал) | 1 өдөр |
| 2 | Багц 2: тест/тоглоом/судалгаа/OKR/KPI/360/файл (≈50) | 1–1½ өдөр |
| 3 | Багц 3: `users`, `user_org_units` (нэвтрэлтийн замууд `dbSystem`) + үлдсэн; хүүхэд хүснэгтүүд | 1–2 өдөр |
| 4 | Fallback-ыг fail-closed (session-гүй → зөвхөн тодорхой зөвшөөрөгдсөн замууд) | ½ өдөр |

Нийт ≈ 5–6 өдөр (ROADMAP-ийн 5–8-ийн доод хэсэг), багц бүр тусдаа PR + production rollout, бүрийг буцаах SQL-тэй.

**Архитектурын шийдвэр (хэрэглэгч):** (а) энэ загвараар (org-ийн pool + startup параметр) явах; (б) одоогийн `withOrg`-ийг дуудлага бүрт (сар орчим); (в) RLS 3-р шатыг хойшлуулж апп түвшний шүүлтээр үлдээх. **Зөвлөмж: (а).**
