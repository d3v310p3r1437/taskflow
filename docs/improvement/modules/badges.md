# Модуль: Цол (badges)

Уншсан огноо: 2026-11-04. Код өөрчлөөгүй, зөвхөн унших.

## 1. Зорилго
Ажилтны амжилтыг цол + түвшин (tier 1–4) -ээр хүлээн зөвшөөрнө. Автомат цол нь бусад модулийн lifetime (бүх цагийн) метрикээс (ажилласан жил, тэнцсэн тест, магтаал г.м.) тооцогдоно; гар цол нь админаар олгогдоно. Дүрэм: leaderboard байхгүй, tier буурахгүй, үнэлгээ/цалинтай холбоогүй (`src/db/schema/badges.ts:7-9`). Ажилтан цолоо бусдад харуулахыг OPT-IN-ээр өөрөө шийднэ.

## 2. Үйлдлүүд
- Админ (`badge:manage`): цолны нэр/тайлбар/icon/идэвхтэй эсэх засах, tier-ийн нэр/өнгө/чимэглэл/босго засах, эрэмбэ солих, шинэ ГАР цол үүсгэх, гараар олгох, "Дахин тооцох".
- Ажилтан (`/my-profile`): өөрийн цол + дэвшил (5 од, % ), featured (аватар хүрээ) цол сонгох, цол тус бүрийг нуух, "Цол харуулах" (opt-in) асаах/унтраах.
- Систем: өдөрт нэг удаа org бүрийн бүх идэвхтэй ажилтныг тооцож, шинэ tier-ийг мэдэгдэл + feed-д зарлана.
- Бусад модуль: аватар хүрээний featured tier (layout header, feed, chat, hr/[id]) — `resolveFeaturedTiers`.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | `key` тогтмол (метрик холбоно), `name` засагдана. `UNIQUE(org, key)` | `schema/badges.ts:35-37,50` |
| 2 | Tier буурахгүй: `finalTier = max(existing, newTier)` | `compute.ts:124` |
| 3 | Tier тодорхойлох: tiers level өсөхөөр, `value >= threshold` бүрийн хамгийн сүүлийн level | `compute.ts:19-25` |
| 4 | Fail-safe: метрик `null` → олгохгүй, байгааг хөндөхгүй | `compute.ts:110` |
| 5 | Идэвхтэй, `metric_source='auto'`, танигдсан `auto_metric`-тэй def л тооцогдоно; manual алгасна | `compute.ts:36-41` |
| 6 | Зөвхөн tier-тэй def тооцогдоно (`tiers.length===0` → continue) | `compute.ts:107` |
| 7 | Түүх: tier бүр `badge_history`-д нэг удаа, `fromTier+1..toTier` бүгдийг бичнэ; `UNIQUE(user,def,tier)` + `onConflictDoNothing` | `compute.ts:98-102,148`; `schema:121` |
| 8 | `employee_badges` `UNIQUE(user,def)`; шинэ мөр `onConflictDoNothing` | `schema:97`; `compute.ts:139` |
| 9 | Бичилт `db.transaction` дотор (insert badges, update, insert history) | `compute.ts:137-150` |
| 10 | Query тоо хэрэглэгчийн тооноос үл хамаарна (batch resolver) | `compute.ts:29-31`; `metrics.ts:198-259` |
| 11 | Метрик = lifetime, period шүүлтгүй | `metrics.ts:4`; `metric-defs.ts:4` |
| 12 | `tenure_years` = `employment_history(is_internal)` start_date БА `employee_appointments.appointed_date`-ийн хамгийн эрт, `AGE` бүтэн жил | `metrics.ts:26-49` |
| 13 | `position_years` = `is_current` томилгоонуудын хамгийн эртийн огнооноос бүтэн жил | `metrics.ts:51-70` |
| 14 | `quiz_passed_count` = тэнцсэн DISTINCT quiz, mode `standard`/`compliance` (practice хасагдана) | `metrics.ts:74-95` |
| 15 | `briefing_ack_count` = ack мөрийн тоо (өдөрт нэг: `UNIQUE(user, ack_date)`) → өдрийн тоо | `metrics.ts:97-107`; `schema/briefings.ts:52` |
| 16 | `kudos_received` = `kudos_recipients` мөр (устгагдсан постыг хасахгүй); `kudos_given` = `feed_posts` type=kudos, `deleted_at IS NULL` (пост тоолно, хүлээн авагч биш) | `metrics.ts:109-138` |
| 17 | `service_completed` = `service_requests.status='completed'` assignee-ээр | `metrics.ts:140-156` |
| 18 | `survey_review_count` = survey_responses + review_assignments(submitted) нийлбэр | `metrics.ts:159-185` |
| 19 | `new_member`: ажилласан өдөр ≥30 → 1, эс бөгөөс null | `metrics.ts:238-244` |
| 20 | count метрик өгөгдөлгүй бол 0 (null биш); tenure/position/new_member өгөгдөлгүй → null | `metrics.ts:189-191,250-255` |
| 21 | Гар олголт: зөвхөн manual def, tier тухайн def-д байх, хэрэглэгч org-д байх; `GREATEST(tier, lvl)` (буурахгүй) | `badges.ts:344-389` |
| 22 | Гар цол үүсгэх: 1–4 tier, key=`manual_<uuid8>`, auto үүсгэхгүй (метрик кодод тогтмол) | `badges.ts:77-82,262` |
| 23 | Өнгө: `var(--badge-*)` preset ЭСВЭЛ `oklch(L C H)` regex, ≤40 тэмдэгт | `badges.ts:48-54`; `color.ts:71` |
| 24 | Босго `z.coerce.number().min(0)` (өсөх дараалал шалгахгүй — асуудал #2) | `badges.ts:67,74` |
| 25 | Opt-in: `badges_visible` default false. Мөр байхгүй/false → бусдад хүрээ, feed, профайл нуугдана; өөртөө үргэлж харагдана | `schema:138`; `featured.ts:82`; `my-badges.ts:181` |
| 26 | Featured: тохируулсан+идэвхтэй+нуугаагүй, эс бөгөөс хамгийн өндөр tier (тэнцвэл бага sortOrder) | `featured.ts:87-97` |
| 27 | Нуусан цол featured байсан бол featured цэвэрлэгдэнэ; featured болгохдоо өөрийн, идэвхтэй, нуугаагүй байх | `my-badges.ts:227-241,296-305` |
| 28 | Прогресс: `(value-base)/(next-base)` clamp 0..1; дээд tier → 100%/5 од | `progress.ts:22-54` |
| 29 | Зарлал: `announced_at IS NULL` мөрийг `UPDATE…FOR UPDATE SKIP LOCKED…RETURNING`-ээр АТОМ эзэмшиж, зөвхөн эзэмшсэн мөрд пост/мэдэгдэл үүсгэнэ (LIMIT 200) | `badges-auto.ts:53-66` |
| 30 | Ажилтанд мэдэгдэл visibility-аас үл хамаарч; feed пост зөвхөн `badges_visible===true` | `badges-auto.ts:104-114` |
| 31 | Идэвхгүй ажилтан/цол → эзэмшинэ ч (announced болно) пост/мэдэгдэлгүй | `badges-auto.ts:96-98` |
| 32 | Өдрийн guard: org бүрд process-д `Map<orgId, date>` | `badges-auto.ts:17,26-27` |
| 33 | Org тусгаарлалт: бүх actions `getSessionOrgId()` + `organization_id` шүүлт (доор шалгасан) | `badges.ts`, `my-badges.ts`, `compute.ts` |

## 4. Төлөвийн шилжилт
Албан ёсны status багана байхгүй. Практик "амьдралын мөчлөг":
- `employee_badges.tier_level`: 0(мөргүй) → 1 → … → 4, ЗӨВХӨН өсөнө (`compute.ts:124`; `badges.ts:382`). Буурах зам байхгүй (админ ч устгах action байхгүй).
- `badge_history.announced_at`: NULL → timestamp (нэг чиглэл) `badges-auto.ts:56`.
- `badge_definitions.is_active`: админ true⇄false (`badges.ts:157`). false үед compute алгасна, нуугдана; буцаахад tier хэвээр.
- `employee_badges.is_hidden`, `user_badge_settings.badges_visible`: ажилтан toggle.

## 5. Файлууд
- Routes: `src/app/(app)/(guarded)/settings/badges/page.tsx`; `/my-profile` (`src/app/(app)/my-profile/page.tsx:32,193` — жагсаалтаас гадуур); layout `src/app/(app)/layout.tsx:61,71`.
- Components: `.../settings/badges/_components/BadgesClient.tsx`, `IconPicker.tsx`; `src/app/(app)/my-profile/_components/MyBadgesSection.tsx`; `src/components/badges/BadgeMedal.tsx`.
- Actions: `src/server/actions/badges.ts` (админ), `my-badges.ts` (ажилтан), `badges-auto.ts` (өдөр тутмын).
- Schema: `src/db/schema/badges.ts`.
- Lib: `src/lib/badges/{compute,metrics,metric-defs,progress,featured,seed,seed-data,icons,color}.ts`.
- Scripts: `scripts/{seed-badges,backfill-badge-announced,backfill-badge-icons,notify-existing-badges}.ts`.
- Холбогдох гадаад файл: `src/server/actions/feed.ts:633-720` (медаль/featured), `chat.ts:288,1132`, `hr/[id]/page.tsx:81`, `AutoCelebrationCard.tsx:20,47`, `organizations.ts:135` (org seed), `src/lib/default-roles.ts:28`, `scripts/seed.ts:147,272`, `scripts/backfill-permissions.ts:79,99`, `src/db/schema/feed.ts:36-41,56`.

## 6. Өгөгдлийн хүснэгтүүд (бүгд `organization_id` NOT NULL, org cascade)
| Хүснэгт | Гол багана | Unique / FK |
|---|---|---|
| `badge_definitions` | key, name, description, icon, metric_source(auto/manual), auto_metric, is_active, sort_order | UNIQUE(org,key); idx(org,sort) |
| `badge_tiers` | badge_definition_id→def CASCADE, tier_level 1–4, name, color varchar(40), icon, threshold_value numeric | UNIQUE(def,level) |
| `employee_badges` | user_id→users CASCADE, badge_definition_id CASCADE, tier_level, current_value numeric, awarded_at, is_hidden | UNIQUE(user,def); idx(org,user) |
| `badge_history` | user, def, tier_level, awarded_at, announced_at(NULL default) | UNIQUE(user,def,tier) |
| `user_badge_settings` | PK user_id, featured_badge_id→def SET NULL, badges_visible default false | PK=user_id (нэг org) |

Тэмдэглэл: tier_level 1–4 нь DB CHECK-гүй (зөвхөн Zod). `feed_posts.badge_definition_id/badge_tier_level` FK-гүй uuid/int (`schema/feed.ts:40-41`).

## 7. Server action
| Action | Эрх | Org шүүлт | Транзакц | Revalidate |
|---|---|---|---|---|
| `getBadgeDefinitions` `badges.ts:94` | badge:manage | def, tier `organization_id` | — | — |
| `updateBadgeDefinition` `:138` | badge:manage | `id AND org` | үгүй (1 update) | /settings/badges; audit |
| `updateBadgeTier` `:179` | badge:manage | `id AND org` | үгүй | /settings/badges; audit |
| `reorderBadges` `:220` | badge:manage | `id AND org` (гадаад id чимээгүй алгасна) | тийм | /settings/badges |
| `createBadgeDefinition` `:249` | badge:manage | org session-оос | тийм (def+tiers) | /settings/badges; audit |
| `recomputeBadges` `:302` | badge:manage | org users | compute дотор | /settings/badges; audit |
| `awardManualBadge` `:328` | badge:manage | def, tier, user бүгд org | тийм | /settings/badges; audit |
| `getOrgUsersForBadge` `:408` | badge:manage | users org + active | — | — |
| `getMyBadges` `my-badges.ts:133` | session | org+user | — | — |
| `getUserBadges(userId)` `:169` | session (permission-гүй) | `user_badge_settings.organization_id=org` → гадаад org-ын userId хоосон | — | — |
| `setFeaturedBadge` `:217` | session | org | үгүй | /my-profile |
| `toggleBadgesVisible` `:253` | session | org | үгүй | /my-profile |
| `setBadgeHidden` `:276` | session | org | үгүй (2 update) | /my-profile |
| `checkBadgesDaily` `badges-auto.ts:20` | layout-аас, эрх шалгахгүй | org=session user org | compute дотор; announce транзакцгүй | /feed |

Бүх action `try/catch`-ээр бүх алдааг ерөнхий мессеж болгон залгидаг (FORBIDDEN-ийг ч).

## 8. Background / цагийн ажил
- `checkBadgesDaily` — "lazy daily" check: `(app)/layout.tsx:61` дахь `Promise.all` дотор ХҮСЭЛТ БҮРД дуудагдана; process-ийн `Map` guard-аар өдөрт org бүрд нэг удаа ажиллана (`badges-auto.ts:17,26-27`). Өдрийг PG `CURRENT_DATE` (серверийн TZ) өгнө. Дараа нь `announceBadgeTiers`.
- Cron/queue байхгүй. Restart бол guard цэвэрлэгдэнэ (давталт аюулгүй — idempotent).

## 9. Мэдэгдэл
- `announceBadgeTiers` `badges-auto.ts:104-111`: type=`badge_tier`, title "Шинэ цол", ажилтанд өөрт нь, шууд `db.insert(notifications)` (`notify()` биш — системийн мэдэгдэл, actor байхгүй; CLAUDE.md-ийн `void notify` дүрмээс санаатай зөрсөн, тайлбартай `:100-103`). `await`-тай, transaction гадна.
- `scripts/notify-existing-badges.ts:70-79`: нэг удаагийн "Танд цол байна".
- Гар олголтод тусдаа мэдэгдэл код БАЙХГҮЙ (зөвхөн дараагийн өдрийн daily announce-аар).
- Feed пост: `badges-auto.ts:117-130` (type=auto, autoType=badge_tier).

## 10. Үүрэг × эрх
| Үйлдэл | super-admin | org-admin | HR | Нэгжийн удирдлага | Энгийн ажилтан | Тест өгөгч |
|---|---|---|---|---|---|---|
| /settings/badges, def/tier засах, олгох, дахин тооцох | тийм (`*`) | тийм (`default-roles.ts:28`) | үгүй (`hrKeys`-д байхгүй) | үгүй | үгүй | үгүй |
| Өөрийн цол харах/featured/hide/opt-in | тийм | тийм | тийм | тийм | тийм | `/quiz`-д хумигдсан тул /my-profile хандалт Шалгах боломжгүй |
| Бусдын цол харах (opt-in хийсэн бол) | тийм | тийм | тийм | тийм | тийм | — |
`getUserBadges`-д эрх шалгалт байхгүй (бүх нэвтэрсэн хэрэглэгч, зөвхөн opt-in ажилтны). Нэгжийн scope (`:unit`) байхгүй.

## 11. Хэрэглэгчийн урсгал
1. Админ `/settings/badges` → `BadgesClient` tier-ийн босго засна (`saveTier`, `BadgesClient.tsx:151`) → `updateBadgeTier` (Zod, org+эрх) → DB → toast. Үр дүн шууд тооцогдохгүй; "Дахин тооцох" (`recomputeBadges`) эсвэл маргаашийн daily check хүлээнэ.
2. Өдрийн эхний хуудас нээлт → layout → `checkBadgesDaily` → бүх идэвхтэй ажилтан → `computeBadgesForUsers` → `announceBadgeTiers` (мэдэгдэл + opt-in бол feed пост).
3. Ажилтан `/my-profile` → мэдэгдэлд link → `MyBadgesSection` → "Идэвхжүүлэх" → `toggleBadgesVisible(true)` → хүрээ/feed/бусдын профайлд харагдана. Optimistic UI + алдаа дээр буцаалт.
4. Гар олголт: админ "Гараар олгох" → `awardManualBadge` → upsert + history (announced_at NULL) → дараагийн daily announce.

## 12. Хуудаснууд
| Route | Зорилго | Үүрэг | Орох зам |
|---|---|---|---|
| `/settings/badges` | Цол тохиргоо (жагсаалт, tier, олгох, үүсгэх, дахин тооцох) | badge:manage (page дотор `redirect("/forbidden")` `page.tsx:8-10` + action) | /settings карт (`settings/page.tsx:38`) |
| `/my-profile` (хэсэг) | Миний цол | бүх нэвтэрсэн | профайл |
| Feed карт `AutoCelebrationCard` | Шинэ цол зарлал | org-ын бүх хэрэглэгч | /feed |
| Аватар хүрээ (header, chat, feed, hr/[id]) | featured tier | opt-in хийсэн ажилтан | — |

## 13. Бусад модультай хамаарал
Уншдаг: `employee_profiles`, `employment_history`, `employee_appointments` (HR), `quiz_attempts/quizzes`, `briefing_acknowledgments`, `kudos_recipients/feed_posts`, `service_requests`, `survey_responses`, `review_assignments`. Бичдэг: `feed_posts`, `notifications`, `audit_logs`. Org үүсэхэд `seedBadgesForOrg` (`organizations.ts:135`). Өгөгдөл өгдөг: feed (featured/медаль), chat, hr/[id], layout header.

## 14. Хэрэгжилтийн байдал
Бүрэн ажиллах хэлбэртэй: engine, admin UI, ажилтны харагдац, opt-in, feed зарлал, seed, backfill. Дутуу: гар олголтод шууд мэдэгдэл/зарлал, цол устгах/ цуцлах (tier буурахгүй зарчмаар санаатай), нэгж-scope, tier босго дарааллын validation. Тест (`npm test`) бүрхэлт Шалгах боломжгүй (жагсаалтад тест файл байхгүй).

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Байршил | Тайлбар / давтах зам |
|---|---|---|---|
| 1 | **Ноцтой** | `BadgesClient.tsx:418`, `badges.ts:67`, `compute.ts:22,125`, `metrics.ts:250-255` | Tier босго хоосон/буруу оруулбал `Number(x)\|\|0` → 0 болно, сервер `min(0)` зөвшөөрнө. Count метрик өгөгдөлгүй үед 0 буцаадаг тул `0>=0` → БҮХ идэвхтэй ажилтанд tier олгогдоно (daily check автоматаар, "Дахин тооцох" шаардлагагүй). Tier буурахгүй тул буцаах арга үгүй (админд устгах action байхгүй), дээр нь мэдэгдэл + feed зарлал үерлэнэ. Давтах: tier босго хоослоод хадгалах → маргааш layout. |
| 2 | Дунд | `badges.ts:63-75`, `compute.ts:19-25` | Tier босго өсөх дарааллыг шалгадаггүй (t2<t1 болгож болно). `resolveTier` level дарааллаар сүүлийн тохирохыг авдаг тул утга нь тогтворгүй/өндөр tier алгасалт. |
| 3 | Дунд | `compute.ts:116-130,138-150` | Зэрэгцээ тооцоо (өдөр тутмын + гар "Дахин тооцох" эсвэл олон process) стандарт `existing` snapshot-ыг transaction ГАДНА уншдаг; update нь `GREATEST` биш (`:141-146`). Нэг нь tier-ийг өсгөсний дараа нөгөө нь хуучин `finalTier`-ээр дарж (жишээ нь босго өөрчлөгдсөн үед) буурах боломжтой — "буурахгүй" баталгаа зөвхөн app-level. `awardManualBadge` л SQL `GREATEST` ашигладаг (`badges.ts:382`). |
| 4 | Дунд | `badges-auto.ts:55-66 vs 95-132` | Эзэмшил (claim) ба пост/мэдэгдэл үүсгэх транзакцгүй. Claim хийсний дараа insert алдвал (DB/ сүлжээ) мөр `announced` болсон хэвээр, зарлал/мэдэгдэл үүрд алдагдана. Мөн `innerJoin badgeTiers` (`:85-91`) tier мөр байхгүй бол чимээгүй алгасна. |
| 5 | Дунд | `badges-auto.ts:26-27,38-40` | `orgDailyCache.set` ажлаас ӨМНӨ, `catch {}` алдааг залгина → тооцоо алдвал тухайн өдөр дахин оролдохгүй, лог ч үгүй. |
| 6 | Дунд | `(app)/layout.tsx:61`, `badges-auto.ts:29-37` | Өдрийн эхний хүсэлт бүх ажилтны compute + announce-ийг layout-ийн `Promise.all` дотор БЛОКЛОЖ хүлээнэ → тэр хэрэглэгчийн хуудас удаан. Мөн `recomputeBadges`-д (`badges.ts:302`) rate-limit/ дахин дарахаас хамгаалалт үгүй. |
| 7 | Дунд | `compute.ts:98-102`, `badges-auto.ts:104-130` | Шинэ org/шинэ def/босго бууруулалт үед нэг хэрэглэгчид tier бүрээр мэдэгдэл + feed пост үүснэ (0→3 бол 3 пост). Өдөрт LIMIT 200 (`:59`) тул үлдсэн нь дараа өдрүүдэд тарна. Нийт нэгтгэсэн (хамгийн өндөр tier) зарлал биш. |
| 8 | Дунд | `BadgesClient.tsx:136-145` | Тайлбар/icon-ыг цэвэрлэх боломжгүй: хоосон утга `undefined` болж `patch.description ?? badge.description` өмнөх утгыг сэргээнэ. Давтах: тайлбарыг арилгаад хадгалах → хуучин хэвээр. |
| 9 | Дунд | `feed.ts:633-720` (гадаад), `badges-auto.ts:113-130` | Feed-д нийтэлсэн `badge_tier` пост нь render үед `badges_visible`/def `is_active`-г дахин шалгадаггүй: ажилтан opt-out хийсэн ч пост бусдад үлдэнэ (нууцлал). Контент нэр текстээр хатуу бичигдсэн (`:122`) — def нэр өөрчлөхөд шинэчлэгдэхгүй. |
| 10 | Дунд | `scripts/backfill-badge-announced.ts:26-30` | Идемпотент ТЭМДЭГЛЭГЭЭ ХУДАЛ: дахин ажиллуулбал шинээр олгогдсон, зарлагдаагүй бүх tier-ийг "зарлагдсан" болгож feed/мэдэгдлийг чимээгүй залгина. Org-оор шүүлтгүй, dry-run/ confirm байхгүй. |
| 11 | Бага-Дунд | `scripts/backfill-badge-icons.ts:49-53` | `icon IS NULL` нөхцөл нь "админ чимэглэлийг санаатай хоосон болгосон"-той ялгагдахгүй → дахин ажиллуулбал админы сонголтыг дарна; бүх org-д (org-оор шүүлтгүй). |
| 12 | Дунд | `metrics.ts:109-119 vs 121-138` | `kudos_received` устгагдсан постыг хасдаггүй, `kudos_given` хасдаг — тэгш бус. Мөн kudos_given нь пост тоолдог тул олон пост үүсгэж "farm" хийх боломжтой (rate-limit Шалгах боломжгүй). |
| 13 | Бага | `metrics.ts:238-244`, `seed-data.ts:131-135`, `metric-defs.ts:37` | `new_member` ("Шинэ гишүүн") нь ажилд орсноос 30 хоногийн ДАРАА олгогддог — нэр/утга зөрчилтэй. Мөн tenure data байхгүй ажилтан хэзээ ч авахгүй (null). |
| 14 | Бага | `metrics.ts:26-49`, `badges-auto.ts:23` | `CURRENT_DATE` нь DB-ийн цагийн бүс (UTC үед UTC+8-аас хоцорно); өдрийн guard, жил/өдөр тооцоо хоёулаа үүнд найдна. `employee_id IN (…)` raw sql.join (`:29`) — параметржсэн тул аюулгүй, том жагсаалтад params хязгаартай. |
| 15 | Бага | `badges.ts:264-286` | `sortOrder = countRows.length` уншилт транзакц гадна → зэрэгцээ үүсгэлтэд давхар sort_order. Ач холбогдол багатай. |
| 16 | Бага | `badges.ts:220-245`, `BadgesClient.tsx:122-132` | `reorderBadges` нь гадаад/буруу id-г чимээгүй алгасаж, хэсэгчилсэн жагсаалтыг хүлээн авна; клиент алдаа дээр эрэмбийг буцаадаггүй. |
| 17 | Бага | `badges.ts:344-350` | `awardManualBadge` идэвхгүй def-д олгохыг шалгадаггүй; олгоход `current_value` шинэчилдэггүй (`:382`); дээд tier өөр хүнд зориулж доод tier-ийн history үүсгэдэггүй (lvl>1 бол зөвхөн lvl). |
| 18 | Бага | `badges.ts:59,189`; `schema:64` | `tier_level` 1–4 DB-д CHECK-гүй; `icon` сервер `max(50)`, UI `maxLength 8` — зөрүү. Ямар ч текст `BadgeGlyph` fallback-аар текст болж рендерлэгдэнэ (React escape — XSS-гүй). |
| 19 | Бага | `badges.ts:131,172,…` | Бүх catch ерөнхий мессеж — FORBIDDEN/Zod/DB алдааг ялгахгүй, лог байхгүй (debug хэцүү). |
| 20 | Бага | `BadgeMedal.tsx:90`, `MyBadgesSection.tsx:177-185`, `BadgesClient.tsx:80,261` | Шууд өнгө: `text-white`, `bg-amber-*`, `text-amber-600`, `text-green-600`; `color-mix(... white/black)` literal. CLAUDE.md палитр зөвшөөрдөг, гэвч `--warning/--success` токен хараахан байхгүй; `text-white` нь dark/light-д токен биш. Tier өнгө custom OKLCH нь тогтмол (dark/light хоёуланд адил) — зөвхөн анхааруулга (`color.ts:59`). |
| 21 | Бага | `MyBadgesSection.tsx:15-18,95` | "Дараагийн шат хүртэл N" count метрикт нэгжгүй (зөвхөн жил нэмдэг). |
| 22 | Бага | `seed.ts:14-53` vs `scripts/seed-badges.ts:20-59` | Seed логик хоёр газар хуулбарлагдсан (drift эрсдэл). `process.argv[1]?.includes("seed-badges")` (`:76`) эмзэг. |
| 23 | Бага | `schema/feed.ts:56`, `badges-auto.ts:126` | `feed_auto_posts_dedup_idx` нь `eventDate=NULL` үед PG-д давхардлыг сэргийлэхгүй; давхардал зөвхөн `announced_at` claim-д тулгуурлана (`onConflictDoNothing` хоосон хамгаалалт). |

Org тусгаарлалт: шалгасан. `compute.ts` (defs/tiers/profiles/existing бүгд `organizationId`), `metrics.ts` (бүх source `organization_id`; `quizzes` join org шүүлтгүй ч attempts шүүгдсэн), `badges.ts` бүх action, `my-badges.ts`, `featured.ts` (settings + badges org шүүлттэй). `getUserBadges` гадаад org-ын userId-д хоосон (setting org шүүлтээр). Дутагдал: `awardManualBadge`-д target user `isActive`-ийг шалгадаггүй (жижиг). Seed/backfill scripts org-хоорондын ажиллагаа зориудын (бүх org).

## 16. Уншсан файлууд
- [x] scripts/backfill-badge-announced.ts
- [x] scripts/backfill-badge-icons.ts
- [x] scripts/notify-existing-badges.ts
- [x] scripts/seed-badges.ts
- [x] src/app/(app)/(guarded)/settings/badges/_components/BadgesClient.tsx
- [x] src/app/(app)/(guarded)/settings/badges/_components/IconPicker.tsx
- [x] src/app/(app)/(guarded)/settings/badges/page.tsx
- [x] src/app/(app)/my-profile/_components/MyBadgesSection.tsx
- [x] src/components/badges/BadgeMedal.tsx
- [x] src/db/schema/badges.ts
- [x] src/lib/badges/color.ts
- [x] src/lib/badges/compute.ts
- [x] src/lib/badges/featured.ts
- [x] src/lib/badges/icons.ts
- [x] src/lib/badges/metric-defs.ts
- [x] src/lib/badges/metrics.ts
- [x] src/lib/badges/progress.ts
- [x] src/lib/badges/seed-data.ts
- [x] src/lib/badges/seed.ts
- [x] src/server/actions/badges-auto.ts
- [x] src/server/actions/badges.ts
- [x] src/server/actions/my-badges.ts
