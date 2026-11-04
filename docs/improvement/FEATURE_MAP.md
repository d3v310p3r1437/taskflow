# TaskFlow — Функцийн зураглал (Feature Map)

> Эх сурвалж: `docs/improvement/modules/*.md` дахь "12. Хуудаснууд", "13. Бусад модультай хамаарал", "14. Хэрэгжилтийн байдал" хэсгүүд, `FILE_INVENTORY.md`, `modules/platform.md` дахь sidebar жагсаалт. Код ажиллуулж шалгаагүй; баримтад байгаагаас өөр зүйл зохиогоогүй. Баримтад байхгүй зүйлийг "Тодорхойлогдоогүй/Тодорхойгүй" гэж тэмдэглэв.

## 1. Хураангуй

| Үзүүлэлт | Тоо |
|---|---|
| Модуль | 28 |
| Эх кодын файл (git-д бүртгэлтэй) | 788 |
| Хуудас (page route, баримтад дурдсанаар) | 125 |
| API route (`/api/*`) | 12 |
| Файл үйлчилгээний route (`/uploads/[...path]`) | 1 |
| Sidebar-ын цэсийн зүйл | 59 (13 нэртэй бүлэг + нэргүй дээд бүлэг + доод "Тохиргоо"; `platform.md` жагсаалтаас тоолсон) |

Байдлаар (модулийн түвшинд, доорх шалгуураар):

| Байдал | Модулийн тоо | Модулиуд |
|---|---|---|
| Бүрэн | 10 | badges, briefings, chat, kpi, notifications, okr, org-values, review360, surveys, wordsearch |
| Дутуу | 18 | announcements, audit, auth-rbac, crossword, dashboard, evaluations, feed, files, hr, leave, letters, meetings, org-structure, platform, quiz, requests, tasks, work-schedule |
| Орхисон | 0 (модулийн түвшинд) | Харин хэсэг функц орхигдсон: auth-rbac (`user_roles.org_unit_id` scope), dashboard (`RecentActivity`), meetings (`approved` төлөв), kpi (snapshot) |
| Ажиллахгүй | 0 (модулийн түвшинд) | Харин хэсэг функц ажиллахгүй: tasks (`startTask`), requests (>6MB хавсралт), announcements (шинэ зарлалд файл), evaluations (`evaluation_criteria`/`grade_scale`) г.м. — доорх хүснэгтэд |

Шалгуур (энэ баримтад хэрэглэсэн):
- **Бүрэн** — модулийн үндсэн урсгалууд баримтын §14-д "бүрэн/ажиллана" гэж тэмдэглэгдсэн; "ажиллахгүй/хэрэгжээгүй" гэж нэрлэсэн функц байхгүй (зөвхөн сайжруулалтын дутагдал).
- **Дутуу** — §14-д "ажиллахгүй", "хэрэгжээгүй", "орхисон" гэж нэрлэсэн функц/spec-ийн хэсэг байгаа, эсвэл үндсэн урсгалд дутагдал байна.
- **Орхисон / Ажиллахгүй** — модуль бүхлээрээ орхигдсон/ажиллахгүй гэсэн баримт олдоогүй тул модулийн түвшинд 0.
- Туршилтын тэмдэглэл: okr, review360 баримтад "ажиллуулж туршаагүй (зөвхөн код уншсан)" гэсэн; бусад ихэнх нь мөн код уншлагад тулгуурласан.

## 2. Модулиудын хүснэгт

| Модуль | Зорилго | Файл | Хуудас | Байдал | Байдлын гол шалтгаан |
|---|---|---|---|---|---|
| announcements | Байгууллага/нэгжийн зарлал нийтлэх, уншсан тэмдэглэх | 18 | 5 | Дутуу | Шинэ зарлалд файл хавсаргах ажиллахгүй (№1); архив үзэх/сэргээх UI, шатлалаар чиглүүлэх дутуу |
| audit | Үйлдлийн бүртгэл харах, шүүх, Excel | 9 | 1 | Дутуу | Лог бичих/унших/Excel бүрэн; IP хэрэгжээгүй (үргэлж null), login_failed бичигчгүй, ~110 action label-гүй |
| auth-rbac | Нэвтрэлт, session, дүр + эрхийн матриц | 26 | 6 | Дутуу | Нэвтрэлт/дүр CRUD бүрэн; `user_roles.org_unit_id` scope орхисон, RLS хэрэгжээгүй (`CREATE POLICY` 0), forgot-password/rate limit/2FA байхгүй |
| badges | Ажилтны цол (tier) автомат олгох, харуулах | 22 | 1 | Бүрэн | Engine, admin UI, opt-in, feed зарлал, seed, backfill ажиллана; дутуу нь гар олголтын мэдэгдэл, нэгж-scope; тест харагдахгүй |
| briefings | Өдрийн танилцуулга модал, ХАБЭА, танилцсан тайлан | 13 | 2 (+модал) | Бүрэн | Модал, ack, vision/ХАБЭА засвар, тайлан ажиллана; шинэчлэлийн мэдэгдэл, нэгжийн удамшил байхгүй; тест байхгүй |
| chat | Дотоод чат (хувийн, групп) | 22 | 1 (+глобал widget) | Бүрэн | Чат, групп, reaction, mention, upload, presence бүрэн; reconnect нөхөн синк, rate limit, модерац дутуу |
| crossword | Үгийн сүлжээ тоглоом (сан, үүсгэх, тоглох, тайлан) | 40 | 7 | Дутуу | Үндсэн урсгал бүрэн; үүсгэсний дараа засах action байхгүй, таймер байхгүй; scoped audience-тэй тор үүсгэгчид /quiz-д харагдахгүй (хэсэгчлэн ажиллахгүй) |
| dashboard | Байгууллагын тойм самбар | 3 | 1 | Дутуу | Бүтэц/HR тоо бүрэн; гүйцэтгэлийн KPI самбар байхгүй (CLAUDE.md-тэй зөрнө), `RecentActivity` орхисон, `trend` prop ашиглагдаагүй |
| evaluations | Гүйцэтгэлийн үнэлгээ (self + final, дашбоард, түүх) | 19 | 4 | Дутуу | Эхлүүлэх/self/final/дашбоард бүрэн; `evaluation_criteria` (70/30), `grade_scale`, `/settings/evaluation` хэрэгжээгүй; цуцлах/буцаан нээх орхисон |
| feed | Мэдээллийн урсгал (пост, магтаал, poll, reaction) | 21 | 1 | Дутуу | Пост/kudos/poll/пин/авто пост бүрэн; медиатай текстгүй пост ажиллахгүй, пост засах байхгүй, real-time байхгүй |
| files | Файлын сан (хавтас, хуваалцах, preview) | 13 | 2 | Дутуу | Хавтас CRUD, shares, хайлт бүрэн; >6MB хуулах ажиллахгүй магадлалтай (I1), хувилбар/хогийн сав/мэдэгдэл орхисон |
| hr | Ажилтны профайл, HR дашбоард, хүүхдийн бүртгэл, өөрчлөлтийн хүсэлт | 73 | 8 | Дутуу | CRUD/7+ таб/дашбоард бүрэн; unit-scope хагас, audit хагас (томилгоо/шилжилт/халалт аудитгүй), RLS байхгүй |
| kpi | KPI тодорхойлолт, миний KPI, тайлан | 14 | 3 | Бүрэн | Тодорхойлолт CRUD, manual утга, 3 түвшний тайлан бүрэн; snapshot орхисон, manual утгын түүх UI дутуу, мэдэгдэл байхгүй |
| leave | Ээлжийн амралтын эрх, хүсэлт, үлдэгдэл, календарь, баяр | 34 | 6 | Дутуу | Тооцоо/хүсэлт/календарь бүрэн; `leave:read:unit`-тэй (hr:read-гүй) хэрэглэгчид календарь/үлдэгдэл ажиллахгүй (#3), super-admin баяр нэмэх ажиллахгүй (#1), менежерийн батлах урсгал байхгүй |
| letters | Албан захидал илгээх/хүлээн авах/хариу | 12 | 3 | Дутуу | Илгээх/унших/хариу бүрэн; хавсралт UI-аас үүсэхгүй (орхигдсон), ноорог/засах/устгах/архив байхгүй |
| meetings | Хурал, үүрэг хуваарилах, биелэлт, үнэлгээ | 29 | 4 | Дутуу | Үе 1–2 хэрэгжсэн; даатгалын урсгал менежер биш мэргэжилтэнд ажиллахгүй (I1), `approved` төлөв орхисон |
| notifications | In-app мэдэгдэл (хонх + жагсаалт) | 7 | 1 (+header хонх) | Бүрэн | `notify`, хонх, жагсаалт, уншсан болгох бүрэн; real-time/и-мэйл/mute/pagination байхгүй (санаатай хүрээ) |
| okr | Зорилгын шатлал, мөчлөг, KR, тайлан | 16 | 4 | Бүрэн | Мөчлөг, шатлал, KR, check-in, авто KR, 3 түвшний тайлан ажиллах код; мэдэгдэл, `setObjectiveParent` UI дутуу; ажиллуулж туршаагүй |
| org-structure | Байгууллага, нэгж, нэгжийн төрөл, албан тушаал, хэрэглэгч | 48 | 15 | Дутуу | §14 хэсэг баримтад байхгүй; §7-д: нэгжийн төрлийн action-д org шалгалтгүй, cross-tenant FK, `slugify` кирилл нэрийг хоосон болгоно (create унана), транзакцгүй олон алхам |
| org-values | Байгууллагын үнэт зүйл, алсын хараа/эрхэм зорилго | 5 | 2 | Бүрэн | Values CRUD + эрэмбэ, vision/mission бүрэн; хувилбарын түүх, values audit байхгүй |
| platform | App shell, sidebar, header, shared UI, storage, build/deploy | 121 | 2 | Дутуу | Shell/sidebar бүрэн; theme toggle "system" буцах UI үгүй, header search/org logo орхисон, Geist фонт/`prose` ажиллахгүй, cleanup script guard-аар зогсоно, migrations stale |
| quiz | Тест, дадлага, заавал тест, live quiz, тайлан | 78 | 12 | Дутуу | Сан/standard/practice/compliance/live/импорт/тайлан бүрэн; `/quiz/{id}/result` холбоос 404, expired in_progress attempt нээхэд overlay гацна (§15 #1) |
| requests | Үйлчилгээний хүсэлт (илгээх, гүйцэтгэх, тайлан) | 18 | 4 | Дутуу | Үүсгэх/гүйцэтгэх/татгалзах/тайлан ажиллана; 20MB хавсралт ажиллахгүй (`bodySizeLimit: 6mb`), цуцлах/хугацаа/SLA байхгүй |
| review360 | 360° санал асуулга (мөчлөг, үнэлэгч, нэргүй тайлан) | 20 | 6 | Бүрэн | Мөчлөг, томилгоо, санал өгөх, нэргүй тайлан ажиллах код; subject-ийн өөрийн үр дүнд орох зам, мөчлөг засах/устгах дутуу; туршаагүй |
| surveys | Судалгаа (зөв хариултгүй, нэргүй) | 22 | 7 | Бүрэн | Үүсгэх/нийтлэх/хариулах/тайлан бүрэн; автомат closed, Excel экспорт, сануулга байхгүй |
| tasks | Даалгавар өгөх, илгээх/буцаах, сунгалт, статистик | 16 | 5 | Дутуу | Өгөх/илгээх/буцаах/сунгалт бүрэн; `startTask` ямар ч файлд import хийгдээгүй → `in_progress` төлөв үүсэхгүй; `description` форм дээр орхисон |
| wordsearch | Үг олдог тоглоом (сан, үүсгэх, тоглох, тайлан) | 47 | 7 | Бүрэн | Сан, генератор, тоглолт, SSE leaderboard, тайлан бүрэн; үүсгэсний дараа засах action байхгүй, timer харагдахгүй |
| work-schedule | Цагийн төрөл, сарын хуваарь, миний хуваарь, тайлан | 22 | 5 | Дутуу | Үндсэн функц ажиллана; "Амралт (хуваарийн)" нүдийг UI-аас оноох боломжгүй (№1), нэгжээр шүүлт тайланд буруу (№2), батлах/түгжих урсгал байхгүй |
| **Нийт** | | **788** | **125** | | |

Тэмдэглэл: файлын тоо `FILE_INVENTORY.md`-ийн эхний хүснэгтээс. Хуудасны тоо нь доорх Sitemap-д жагсаасан page route-ийн тоо (header хонх, глобал chat widget, өдрийн танилцуулгын модал зэрэг route биш хэсгийг оруулаагүй). `/my-profile`-ийг hr модульд, `/vision`-ийг org-values модульд, `/forbidden`, `/login`, `/change-password`-ийг auth-rbac модульд тоолсон.

## 3. Хамаарлын зураглал

Чиглэл: A --> B = "A нь B-ийн өгөгдөл/кодыг уншдаг/ашигладаг". Тасархай нум (-.->) = код хуулбарласан загвар (хуваалцсан код биш).

```mermaid
graph LR
  subgraph Суурь
    PLAT[platform]
    AUTH[auth-rbac]
    ORG[org-structure]
    NOTIF[notifications]
    AUDIT[audit]
    FILES[files]
  end

  subgraph Хүний нөөц
    HR[hr]
    LEAVE[leave]
    WS[work-schedule]
    BADGE[badges]
  end

  subgraph Гүйцэтгэл
    TASKS[tasks]
    MEET[meetings]
    REQ[requests]
    KPI[kpi]
    OKR[okr]
    EVAL[evaluations]
    R360[review360]
  end

  subgraph Сургалт/тоглоом
    QUIZ[quiz]
    CW[crossword]
    WSR[wordsearch]
    SURV[surveys]
  end

  subgraph Харилцаа
    FEED[feed]
    CHAT[chat]
    ANN[announcements]
    LET[letters]
    BRF[briefings]
    VAL[org-values]
    DASH[dashboard]
  end

  HR --> ORG
  HR --> LEAVE
  HR --> WS
  HR --> TASKS
  LEAVE --> HR
  LEAVE --> ORG
  WS --> LEAVE
  WS --> HR
  BADGE --> HR
  BADGE --> QUIZ
  BADGE --> FEED
  BADGE --> REQ
  BADGE --> SURV
  BADGE --> R360
  BADGE --> BRF

  TASKS --> HR
  TASKS --> ORG
  MEET --> HR
  MEET --> ORG
  REQ --> HR
  REQ --> ORG
  KPI --> TASKS
  KPI --> MEET
  KPI --> REQ
  KPI --> QUIZ
  KPI --> WS
  KPI --> HR
  OKR --> KPI
  OKR --> HR
  EVAL --> KPI
  EVAL --> HR
  EVAL --> OKR
  EVAL --> TASKS
  EVAL --> MEET
  EVAL --> REQ
  EVAL --> QUIZ
  R360 --> ORG
  R360 --> HR
  R360 -.->|scope хэв маяг| OKR

  CW --> QUIZ
  WSR --> QUIZ
  WSR -.->|архитектур хуулбар| CW
  SURV --> ORG
  SURV -.->|targeting хуулбар| QUIZ
  QUIZ --> HR
  QUIZ --> CW
  QUIZ --> WSR

  FEED --> HR
  FEED --> BADGE
  FEED --> VAL
  FEED --> CHAT
  BRF --> ORG
  BRF --> HR
  BRF --> VAL
  VAL --> HR
  DASH --> ORG
  DASH --> HR
  DASH --> BRF
  ANN --> ORG
  LET --> ORG
  CHAT --> BADGE
  CHAT --> FILES
  PLAT -.->|AudienceSelector импорт| QUIZ
  PLAT -.->|RichTextEditor upload| BRF
  PLAT -.->|FileAttachment| HR
```

Диаграммд зурахгүй нийтлэг хамаарал: бараг бүх бизнес модуль `auth-rbac` (`requirePermission`, `getUnitScopeIds`), `notifications` (`notify`), `audit` (`writeAuditLog`), `platform` (shared UI, storage, `format.ts`)-ийг ашигладаг. `leave-guard`-ийн `activeProfileFilter` нь tasks, meetings, review360, requests, org-values-д хэрэглэгдэнэ. `org-structure` нь `organizations.ts` дотор org үүсэхэд leave (баяр seed), badges (`seedBadgesForOrg`), roles (`createDefaultRolesForOrg`)-ийг дууддаг.

| Модуль | Хамаарах модулиуд (баримтад дурдсанаар) | Тэмдэглэл |
|---|---|---|
| announcements | notifications, audit, org-structure, users, files(storage + `/uploads`), platform(sidebar badge), auth-rbac | feed-ээс тусдаа; badges-ийн feed зарлалтай андуурахгүй |
| audit | auth-rbac (login/logout hook), HR, tasks, meetings, announcements, roles, files, quiz, OKR, 360, KPI (30+ action файл) | Sidebar permission gate |
| auth-rbac | audit, organizations(org-structure), users, quiz (`quiz:take`, compliance gate), hr/leave (`getProfileStatus`, on_leave gate) | Бүх модуль `requirePermission` ашиглана |
| badges | hr, quiz, briefings, feed, requests, surveys, review360; бичих: feed_posts, notifications, audit; өгөгдөл өгөх: feed, chat, hr/[id], layout header | org үүсэхэд `seedBadgesForOrg` |
| briefings | org-structure, hr, platform(RichTextEditor, sanitize, storage, layout), audit, org-values(vision); `leave-guard` эрхийн жагсаалттай синк | Quiz-taker/compliance gate-тэй зэрэгцэж гарна |
| chat | auth-rbac, files(storage + `/uploads`), audit, badges (avatar tier), platform(UserAvatar, ConfirmDialog, layout/header) | `notify` модульд холбогдохгүй; emoji жагсаалтыг feed ашиглана |
| crossword | quiz (`quiz_categories`, `QUIZ_AUDIENCE_TYPE`, `/quiz` тоглогчийн UI, `/quiz/report` таб), org-structure/users (audience), platform(AudienceSelector, UserAvatar...), notifications, audit | Badges-тэй холбоо илрээгүй (Тодорхойгүй) |
| dashboard | organizations(brand), org-values/briefings (`org_vision`), org-structure, positions, hr | Тооцооллын логик `getEmployees()`-тэй давхардсан |
| evaluations | hr (`employee_profiles`, CASCADE), kpi (`metrics.ts`, `compute.ts`), tasks, meetings, schedule, requests, quiz(mode=standard), okr (`eval-refs.ts`, контекст), auth-rbac (`getUnitScopeIds`) | 360° review-тэй өгөгдөл холбогдоогүй |
| feed | hr, badges, org-values, chat (emoji), notifications, audit, storage | |
| files | org-structure (org_units, positions, users), platform(storage, `/uploads`), audit | Бусад модулийн attachment-тай холбоогүй (`repository_files`) |
| hr | leave, org-structure/users, work-schedule, feed/badges, tasks, auth-rbac, notifications/audit, files(storage) | |
| kpi | evaluations(өгөгдөл өгнө), okr (авто KR), tasks, meetings, requests, quiz, work-schedule, hr, org-structure, audit | |
| leave | hr, org-structure, organizations (баяр seed), tasks (`collectDescendantUnitIds`), work-schedule, notifications, audit | `activeProfileFilter` бусад модульд ашиглагдана |
| letters | notifications, audit, auth-rbac, org-structure (recipients), files(storage), platform(sidebar, RichText) | |
| meetings | kpi (`meeting_score`), leave/hr (`activeProfileFilter`, `MANAGEMENT_PERMS`), org-structure, notifications, audit | `scripts/cleanup-test-data.ts` 3 хүснэгтийг цэвэрлэнэ |
| notifications | Header; tasks, meetings, hr, leave, badges, letters, requests, feed, surveys, quiz, chat-аас дуудагдана | Real-time холбоогүй, 60 сек polling |
| okr | evaluations (контекст), kpi (`metric-defs`, авто KR), hr, org-structure, audit | 360° scope хэв маягийг OKR-аас хуулсан |
| org-structure | leave (баяр seed), badges (seed), auth-rbac (дефолт дүр), audit, storage (лого) | Бусад бүх модуль org/unit/position/user-ийг лавлана |
| org-values | feed (kudos), briefings (vision/mission modal), hr/leave (`activeProfileFilter`), audit, auth-rbac | |
| platform | Бүх модуль; layout нь tasks, feed-auto, badges-auto, leave-auto, announcements, letters, requests, briefings, chat, quiz guard-уудыг дууддаг | `AudienceSelector` quiz-д, `RichTextEditor` briefings-д, `FileAttachment` hr-д уяагдсан |
| quiz | crossword, wordsearch (карт, тайлан таб), auth-rbac, notifications, audit, storage, org-structure (audience), proxy.ts (`x-pathname` gate), sidebar | |
| requests | notifications, audit, hr/leave-guard, auth-rbac, org-structure, storage + `/uploads`, platform(RichText, StatusBadge...) | |
| review360 | org-structure, hr (`activeProfileFilter`), notifications, audit, auth-rbac | evaluations, KPI, цолд ХОЛБООГҮЙ; anonymity зарчим surveys-тэй адил |
| surveys | org-structure (targeting), notifications, audit, platform | Quiz targeting-ийг хуулбарласан |
| tasks | hr (HR dashboard-д өгөгдөл өгнө), kpi, leave-guard, org-structure, notifications, audit, storage | CLAUDE.md-ийн `meeting_id`/`plan_item_id`/`task_progress` энэ schema-д байхгүй |
| wordsearch | quiz (audience, `/quiz`, report таб), crossword (архитектур хуулбар), platform, notifications, audit, auth-rbac | Засварыг хоёр модульд давхар хийх эрсдэл |
| work-schedule | leave (`annualLeaveRequests`, `publicHolidays`), hr, audit, platform(sidebar/permissions) | |

## 4. Sitemap

Тэмдэглэгээ: "Sidebar" баганад **Тийм** = `platform.md`-ийн sidebar жагсаалтад шууд байгаа; **Үгүй** = байхгүй (орох замыг зааж өгсөн). "Эрх" баганад "бүгд" = нэвтэрсэн бүх хэрэглэгч (`(guarded)` layout доор). `*:unit` = нэгжийн хүрээний хувилбар. Super-admin `*` эрхтэй тул бүх шалгалтыг давна.

### 4.1 Хуудаснууд

#### announcements
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/announcements` | Миний зарлалууд (pinned + бусад) | бүгд; "Удирдах/Үүсгэх" товч `announcement:manage` | Тийм ("Зарлал", уншаагүй badge) |
| `/announcements/[id]` | Дэлгэрэнгүй, reaction, уншсан жагсаалт | аудитори / author / manage | Үгүй (карт, мэдэгдлийн link) |
| `/announcements/new` | Нийтлэх | `announcement:manage` | Үгүй (товч) |
| `/announcements/[id]/edit` | Засах | author / manage (бусад `/forbidden`) | Үгүй (дэлгэрэнгүйн "Засах") |
| `/announcements/manage` | Бүгдийн жагсаалт | `announcement:manage` | Үгүй (товч) |

#### audit
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/audit-logs` | Үйлдлийн бүртгэл, шүүлт, Excel | `audit:read` (super-admin бүх org) | Тийм ("Үйлдлийн лог") |

#### auth-rbac
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/login` | Нэвтрэх | нийтийн | Үгүй (proxy redirect) |
| `/change-password` | Албадан нууц үг солих | session-тэй | Үгүй ((app)/layout redirect) |
| `/forbidden` | "Хандах эрхгүй" | session-тэй | Үгүй (`guard()` redirect) |
| `/roles` | Дүрийн жагсаалт | `roles:list` | Тийм ("Дүрүүд") |
| `/roles/new` | Дүр нэмэх | `roles:create` (`guard` ороогүй) | Үгүй (товч) |
| `/roles/[id]/edit` | Нэр + эрх засах | `roles:list` (`guard` ороогүй) | Үгүй (хүснэгтийн икон) |

#### badges
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/settings/badges` | Цол тохиргоо (жагсаалт, tier, олгох, дахин тооцох) | `badge:manage` | Үгүй (`/settings` карт) |

Route биш: Feed карт `AutoCelebrationCard`, аватар tier хүрээ (header, chat, feed, hr/[id]), `/my-profile` дахь "Миний цол" хэсэг.

#### briefings
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/briefings/report` | Танилцсан тайлан | `hr:read` \| `safety:manage` \| `briefing:report:unit` | Тийм ("Танилцсан тайлан") |
| `/safety-briefings` | Нэгж бүрийн ХАБЭА засвар | `safety:manage` эсвэл `:unit` | Үгүй (`/settings` карт) |

Route биш: Өдрийн танилцуулгын модал (layout-аас бүх хуудсанд автоматаар).

#### chat
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/chat` | 2 баганат чат | бүгд | Тийм ("Дотоод чат"; header chat icon) |

Route биш: Глобал хөвөх icon + самбар + мини цонх (`layout.tsx:162`), `/chat` дээр нуугдана.

#### crossword
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/crossword/bank` | Асуултын сан | `crossword:manage` | Тийм |
| `/crossword/manage` | Торын жагсаалт | `crossword:manage` | Тийм ("Үгийн сүлжээ үүсгэх") |
| `/crossword/manage/new` | Үүсгэх | `crossword:manage` | Үгүй (жагсаалтын товч) |
| `/crossword/manage/[id]` | Тор харах, төлөвийн үйлдэл, оролцогч | `crossword:manage` | Үгүй (жагсаалтаас) |
| `/crossword/[id]/play?a=` | Тоглох | эзэмшигч, in_progress (эс бол `/quiz`) | Үгүй (`/quiz` "Тоглох") |
| `/crossword/attempts/[id]` | Оноо, үр дүн, тэргүүлэгчид | эзэмшигч, submitted | Үгүй (илгээсний дараа, мэдэгдэл) |
| `/crossword/report` | KPI, тор бүрээр, ажилтнаар | `crossword:manage` | Тийм ("Тайлан") |

#### dashboard
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/dashboard` | Байгууллагын тойм | бүгд | Тийм ("Хяналтын самбар") |

#### evaluations
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/evaluations` | Үнэлгээний жагсаалт, эхлүүлэх | `evaluation:manage(:unit)`; бусдад хоосон жагсаалт | Тийм ("Гүйцэтгэлийн үнэлгээ") |
| `/evaluations/[id]` | Дэлгэрэнгүй (self/final панел) | manage(scope) эсвэл тухайн ажилтан; бусдад `notFound()` | Үгүй (жагсаалт, мэдэгдэл, түүх) |
| `/evaluations/dashboard` | Статистик | `evaluation:manage(:unit)` | Тийм ("Үнэлгээний тайлан") |
| `/my-evaluations` | Өөрийн үнэлгээний түүх | бүгд | Тийм ("Миний үнэлгээ") |

#### feed
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/feed` | 2 баганат урсгал (пост, kudos, poll) | бүгд (session шалгана) | Тийм ("Мэдээллийн урсгал") |

#### files
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/files` | Root хавтаснууд, хайлт | бүгд (manager хавтас үүсгэнэ) | Тийм ("Файлын сан") |
| `/files/[folderId]` | Хавтасны агуулга, upload/share/зөөх | харах эрхтэй; эс бол `/forbidden`, олдохгүй бол 404 | Үгүй (хавтас дарах, хайлт, breadcrumb) |

#### hr
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/hr` | Ажилчдын жагсаалт | `hr:read(:unit)` (sidebar); сервер `getEmployees` (`guard`) | Тийм ("Ажилчид") |
| `/hr/new` | Шинэ ажилтан | `hr:write` (`guard`-гүй) | Үгүй (товч) |
| `/hr/[id]` | Ажилтны дэлгэрэнгүй (табууд) | `guard(getEmployeeById)`; табууд `hr:read`, `hr:read-sensitive`, `schedule:manage`∥`hr:write` | Үгүй (жагсаалтаас) |
| `/hr/[id]/edit` | Ажилтан засах | `hr:write` | Үгүй |
| `/hr/dashboard` | HR дашбоард | `hr:read(:unit)` | Тийм ("HR Дашбоард") |
| `/hr/children` | Хүүхдийн бүртгэл | `hr:read` \| `children:read:unit` | Тийм ("Хүүхдийн бүртгэл") |
| `/hr/change-requests` | Өөрчлөлтийн хүсэлт батлах | `hr:write` | Тийм (badge-тэй) |
| `/my-profile` | Миний профайл | бүгд (`requireSession`) | Тийм ("Миний профайл") |

#### kpi
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/kpi` | Миний KPI | бүгд | Тийм |
| `/kpi/report` | KPI тайлан | хуудас gate-гүй; цэс `hr:read(:unit)` \| `kpi:manage` | Тийм ("KPI тайлан") |
| `/kpi/manage` | KPI тохиргоо | `kpi:manage` | Тийм ("KPI тохиргоо") |

#### leave
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/leave` | Өөрийн эрх, хүсэлтүүд | бүгд | Тийм ("Ээлжийн амралт") |
| `/leave/requests` | Бүх хүсэлт батлах | `hr:write` | Тийм ("Амралтын хүсэлт") |
| `/leave/calendar` | Амралтын календарь | sidebar: `hr:read` \| `leave:read:unit`; бодитоор `hr:read` | Тийм |
| `/leave/balances` | Үлдэгдэл хяналт | sidebar: `hr:read` \| `leave:read:unit`; бодитоор `hr:read` | Тийм |
| `/leave/rules` | Давхцлын дүрэм | `leave:manage` \| `:unit` | Тийм ("Амралтын дүрэм") |
| `/leave/holidays` | Баярын өдрүүд | `hr:write` | Тийм ("Баярын өдрүүд") |

#### letters
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/letters` | Ирсэн/илгээсэн жагсаалт | бүгд | Тийм ("Албан захидал", badge) |
| `/letters/new` | Шинэ захидал | бүгд | Үгүй (товч) |
| `/letters/[id]` | Дэлгэрэнгүй, хариу | хүлээн авагч/илгээгч (эрхгүй ч 404) | Үгүй (жагсаалт, мэдэгдэл) |

#### meetings
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/meetings` | Хурлын жагсаалт | бүгд (менежер бүгдийг, бусад өөрийнхийг) | Тийм ("Хурлын үүрэг") |
| `/meetings/new` | Хурал үүсгэх | `meeting:manage` | Үгүй (товч) |
| `/meetings/[id]` | Хурал, үүрэг, target, биелэлт | менежер эсвэл тухайн хурлын target | Үгүй (жагсаалт, мэдэгдэл) |
| `/meetings/dashboard` | Хурлын тайлан | `meeting:manage` \| `meeting:evaluate` | Тийм ("Хурлын тайлан") |

#### notifications
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/notifications` | Бүх мэдэгдэл (сүүлийн 100) | session-тэй, өөрийнхөө | Үгүй (хонхны "Бүгдийг харах") |

Route биш: Header хонх (сүүлийн 20, уншаагүй тоо).

#### okr
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/okr` | Зорилгын мод | бүгд (root нэмэх `okr:manage`) | Тийм ("Зорилгын мод") |
| `/okr/my` | Миний OKR | бүгд | Тийм |
| `/okr/manage` | Мөчлөг + мод удирдах | `okr:manage` | Тийм ("OKR тохиргоо") |
| `/okr/report` | Нэгдсэн тайлан | sidebar: `hr:read` \| `okr:manage(:unit)`; хуудас эрх шалгахгүй (self scope) | Тийм |

#### org-structure
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/organizations` | Байгууллагын жагсаалт | `organizations:list` | Тийм |
| `/organizations/new` | Байгууллага үүсгэх | зөвхөн super-admin | Үгүй ("Нэмэх") |
| `/organizations/[id]/edit` | Байгууллага засах | `organizations:update` | Үгүй |
| `/units` | Нэгжийн мод | `units:list` | Тийм ("Нэгжийн бүтэц") |
| `/units/new` | Нэгж үүсгэх | `units:create` | Үгүй |
| `/units/[id]/edit` | Нэгж засах | `units:update` | Үгүй |
| `/units/types` | Нэгжийн төрлийн жагсаалт | `unit-types:list` | Үгүй (`/units` дахь товч) |
| `/units/types/new` | Төрөл үүсгэх | `unit-types:create` | Үгүй |
| `/units/types/[id]/edit` | Төрөл засах | `unit-types:update` | Үгүй |
| `/positions` | Албан тушаалын жагсаалт | `positions:list` | Тийм |
| `/positions/new` | Албан тушаал үүсгэх | `positions:create` | Үгүй |
| `/positions/[id]/edit` | Албан тушаал засах | `positions:update` | Үгүй |
| `/users` | Хэрэглэгчийн жагсаалт | `users:list` | Тийм ("Хэрэглэгчид") |
| `/users/new` | Хэрэглэгч үүсгэх | `users:create` | Үгүй |
| `/users/[id]/edit` | Хэрэглэгч засах, нууц үг, хавсралт, роль | `users:list`; нууц үгийн хэсэг `users:update`; роль/хавсралт UI gate-гүй | Үгүй |

#### org-values
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/settings/values` | Үнэт зүйлс удирдах | `values:manage` | Үгүй (`/settings` карт) |
| `/vision` | Алсын хараа / эрхэм зорилго засах | `organizations:update` | Үгүй (`/settings` карт) |

#### platform
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/` | Redirect → `/dashboard` | бүгд | Үгүй |
| `/settings` | Тохиргооны картууд | цэсэнд эрхгүй; карт бүр эрхээр шүүгдэнэ (restricted/compliance/quizTaker үед далдлагдана) | Тийм (доод товч "Тохиргоо") |

`/settings` картууд: `/settings/values` (`values:manage`), `/vision` (`organizations:update`), `/settings/competencies` (`review:manage`), `/settings/badges` (`badge:manage`), `/safety-briefings` (`safety:manage` эсвэл `:unit`). `/settings/evaluation` карт байхгүй.

#### quiz
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/quiz` | Миний тест (live/compliance/standard/practice/crossword/wordsearch) | бүгд | Тийм ("Миний тест") |
| `/quiz/[id]/take?a=` | Тест өгөх | эзэн | Үгүй (Эхлүүлэх/Үргэлжлүүлэх) |
| `/quiz/practice/[id]/take?a=` | Дадлага | эзэн | Үгүй (PracticeCard) |
| `/quiz/attempts/[id]` | Дүн, review, гэрчилгээ | эзэн | Үгүй (submit дараа) |
| `/quiz/live/[sessionId]` | Live: лобби/асуулт/дүн | org-ийн хэрэглэгч (join шалгана) | Үгүй (карт, мэдэгдэл) |
| `/quiz/bank` | Асуултын сан | `quiz:manage` | Тийм ("Асуултын сан") |
| `/quiz/manage` | Тест удирдах жагсаалт | `quiz:manage` | Тийм ("Тест удирдах") |
| `/quiz/manage/new` | Тест үүсгэх | `quiz:manage` | Үгүй |
| `/quiz/manage/[id]` | Тест дэлгэрэнгүй | `quiz:manage` | Үгүй |
| `/quiz/manage/[id]/edit` | Тест засах | `quiz:manage` | Үгүй |
| `/quiz/manage/live/new` | Live session үүсгэх | `quiz:manage` | Үгүй |
| `/quiz/report` | Тайлан (7 таб) | бүгд (scope) | Үгүй (`/quiz` дахь "Тайлан" товч) |

Анхаар: баримтад `/quiz/manage`-ийн дэд route-ууд "/new, /[id], /[id]/edit, /live/new" гэж товчилсон; `/quiz/manage/live/new`-ийн яг prefix Тодорхойгүй.

#### requests
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/requests` | Ирсэн/илгээсэн хүсэлт | бүгд | Тийм ("Үйлчилгээний хүсэлт", badge) |
| `/requests/new` | Шинэ хүсэлт | бүгд | Үгүй (товч) |
| `/requests/[id]` | Дэлгэрэнгүй, гүйцэтгэх/татгалзах | оролцогч (бусад 404) | Үгүй (жагсаалт, мэдэгдэл) |
| `/requests/report` | Тайлан | бүгд (self scope); `hr:read(:unit)` өргөн scope | Үгүй ("Тайлан" товч) |

#### review360
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/evaluations/360` | Мөчлөгийн жагсаалт/үүсгэх | `review:manage(:unit)` | Тийм ("360° санал") |
| `/evaluations/360/[id]` | Мөчлөг удирдах (subject/үнэлэгч, start/close) | `review:manage(:unit)` | Үгүй (жагсаалтаас) |
| `/evaluations/360/my` | Надад томилогдсон | бүгд | Тийм ("Миний үнэлэх санал") |
| `/evaluations/360/review/[assignmentId]` | Санал өгөх форм | reviewer өөрөө | Үгүй (`/my`-аас) |
| `/evaluations/360/result/[subjectId]` | Үр дүн | subject / scope менежер | Үгүй (зөвхөн cycle detail-ийн "Үр дүн" товч) |
| `/settings/competencies` | Ур чадвар | `review:manage` | Үгүй (`/settings` карт) |

#### surveys
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/surveys` | Миний судалгаа | бүгд | Тийм |
| `/surveys/[id]/respond` | Бөглөх | оногдсон хүн | Үгүй (карт) |
| `/surveys/manage` | Удирдах жагсаалт | `survey:manage` | Тийм ("Судалгаа удирдах") |
| `/surveys/manage/new` | Үүсгэх | `survey:manage` | Үгүй |
| `/surveys/manage/[id]` | Дэлгэрэнгүй | `survey:manage` | Үгүй |
| `/surveys/manage/[id]/edit` | Ноорог засах | `survey:manage` (draft биш → 404) | Үгүй |
| `/surveys/manage/[id]/report` | Тайлан | `survey:manage` | Үгүй |

#### tasks
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/tasks/my` | Надад өгөгдсөн | бүгд | Тийм ("Миний даалгавар") |
| `/tasks/assigned` | Миний өгсөн batch | цэс `tasks:assign`; route бүгд | Тийм ("Өгсөн даалгавар") |
| `/tasks/new` | Шинэ даалгавар | `tasks:assign` | Үгүй (товч) |
| `/tasks/unit` | Нэгжийн бүх даалгавар | `tasks:assign` | Тийм ("Нэгжийн даалгавар") |
| `/tasks/[id]` (`?from=unit`) | Дэлгэрэнгүй | оролцогч эсвэл `tasks:assign` | Үгүй (карт, мэдэгдэл) |

#### wordsearch
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/wordsearch/bank` | Үгийн сан | `wordsearch:manage` | Тийм |
| `/wordsearch/manage` | Puzzle жагсаалт | `wordsearch:manage` | Тийм ("Үг олдог үүсгэх") |
| `/wordsearch/manage/new` | Puzzle үүсгэх | `wordsearch:manage` | Үгүй |
| `/wordsearch/manage/[id]` | Дэлгэрэнгүй, оролцогч, фаз | `wordsearch:manage` | Үгүй |
| `/wordsearch/report` | Тайлан | `wordsearch:manage` | Тийм ("Тайлан") |
| `/wordsearch/[id]/play?a=` | Тоглох | эзэмшигч | Үгүй (`/quiz`) |
| `/wordsearch/attempts/[id]` | Үр дүн + live тэргүүлэгчид | эзэмшигч | Үгүй (play-аас, мэдэгдэл) |

#### work-schedule
| Route | Зорилго | Харагдах эрх | Sidebar |
|---|---|---|---|
| `/work-schedule` | Цагийн төрлүүд CRUD | `schedule:manage` | Тийм ("Цагийн төрлүүд") |
| `/work-schedule/positions` | Албан тушаал ↔ default ээлж | `schedule:manage` | Тийм |
| `/work-schedule/monthly` | Сарын хуваарийн матриц + экспорт | `schedule:manage` | Тийм |
| `/work-schedule/report` | Нэгтгэл тайлан (2 таб) | `schedule:manage` | Тийм |
| `/my-schedule` | Миний хуваарь | бүгд | Тийм |

### 4.2 API болон файл үйлчилгээний route

Эрхийн дэлгэрэнгүйг баримт тус бүр өөр түвшинд тодорхойлсон; тодорхойгүйг "Тодорхойгүй" гэж тэмдэглэв.

| Route | Модуль | Зорилго | Хандалт / эрх |
|---|---|---|---|
| `/api/auth/[...all]` | auth-rbac | Better-Auth handler (sign-in/out, session) | Нийтийн (нэвтрэлтийн endpoint) |
| `/api/audit-logs/export` | audit | Үйлдлийн логийн Excel экспорт | `audit:read` (баримт: Тодорхойгүй задралаар) |
| `/api/hr/children/export` | hr | Хүүхдийн бүртгэлийн Excel (ExcelJS, `guardCell`) | action-ээр шалгагдана |
| `/api/chat/stream` | chat | SSE — чатын real-time | session (нэг instance-д түгжигдсэн emitter) |
| `/api/files/[fileId]/download` | files | Хавтасны файл татах | Харах эрхтэй хэрэглэгч (Дэлгэрэнгүй: Тодорхойгүй) |
| `/api/requests/attachments/[attachmentId]` | requests | Хүсэлтийн хавсралт татах | Оролцогч (Тодорхойгүй задралаар) |
| `/api/quiz/[attemptId]/certificate` | quiz | Гэрчилгээ | эзэн (Тодорхойгүй) |
| `/api/quiz/import-template` | quiz | Асуултын импорт Excel загвар | `quiz:manage` (Тодорхойгүй) |
| `/api/quiz/live/[sessionId]/stream` | quiz | Live quiz SSE | session (join шалгана) |
| `/api/crossword/import-template` | crossword | Импорт Excel загвар | `crossword:manage` (Тодорхойгүй) |
| `/api/wordsearch/[id]/stream` | wordsearch | SSE leaderboard | session (Тодорхойгүй) |
| `/api/wordsearch/import-template` | wordsearch | Импорт Excel загвар | `wordsearch:manage` (Тодорхойгүй) |
| `/uploads/[...path]` (`src/app/uploads`) | platform | Файл үйлчилгээ: `private/uploads` (session/org шалгана), `public/uploads/{avatars,logos}` static | session/org |

## 5. Ажиглалт

Зөвхөн модулийн баримтад дурдсанаар. Таамаглал оруулаагүй.

### 5.1 Sidebar-д байхгүй ч route-той хуудас
- Тохиргооны картаар орох: `/settings/values`, `/vision`, `/settings/competencies`, `/settings/badges`, `/safety-briefings` (`/settings` нь sidebar-ын доод товчоор, эрх шалгадаггүй, дотроо карт шүүнэ).
- Төрөлт/тоглолт: `/crossword/[id]/play`, `/crossword/attempts/[id]`, `/wordsearch/[id]/play`, `/wordsearch/attempts/[id]` (орох цэг `/quiz`); `/quiz/[id]/take`, `/quiz/practice/[id]/take`, `/quiz/attempts/[id]`, `/quiz/live/[sessionId]`.
- `/quiz/report` — sidebar-д шууд байхгүй, зөвхөн `/quiz` хуудасны "Тайлан" товчоор; `/requests/report` ба `/okr`-ийн адил тайлан хуудсууд мөн товчоор.
- `/notifications` (хонхны "Бүгдийг харах"), `/forbidden` (`guard()` redirect), `/login`, `/change-password`, `/`.
- Бүх `new`/`[id]`/`edit`/`manage/*` дэд хуудсууд (жагсаалтаас товч, карт, мэдэгдлийн link-ээр).

### 5.2 Давхцалтай / төстэй хуудас, логик
- Асуултын сангууд: `/quiz/bank`, `/crossword/bank`, `/wordsearch/bank` — төстэй CRUD + импорт; crossword ба wordsearch нь ижил архитектур (phase, audience, advisory lock, close sweep) хуулбар тул засварыг хоёр модульд давхар хийх эрсдэл (wordsearch баримт).
- Тайлан: `/crossword/report`, `/wordsearch/report` нь `/quiz/report`-ын "Үгийн сүлжээ"/"Үг олдог" таб-тай (`QuizCrosswordTab`, `QuizWordSearchTab`) зэрэгцэн оршино.
- `dashboard`-ийн тооцооллын логик `getEmployees()`-тэй давхардсан (`page.tsx:21`).
- `AudienceSelector` quiz schema-аас импорт хийгддэг ба quiz targeting-ийг surveys-д, 360° scope-ийг okr-аас хуулбарласан (хуваалцсан код биш).
- Үнэлгээний 3 төрлийн систем зэрэгцэнэ: `/evaluations` (performance_evaluations), `/evaluations/360` (тусдаа, өгөгдөл холбогдоогүй), `/kpi`, `/okr` — evaluations нь KPI/OKR-ийг зөвхөн лавлагаа болгож уншина.
- CLAUDE.md-ийн `evaluations(target_type...)` хүснэгт ашиглагдахгүй; бодит хүснэгт `performance_evaluations`.
- Surveys: sidebar-д `/surveys` ба `/surveys/manage` хоёулаа идэвхтэй харагдана (active шалгалт `startsWith`, platform #23).
- `/hr/change-requests` ба `/leave/requests`, `/leave/holidays` нь ижил `hr:write` эрхээр хамгаалагдсан тусдаа хуудсууд (давхцал биш, мэдээллийн зорилгоор).

### 5.3 Эрх/хандалтын жигд бус байдал (баримтад дурдсан)
- Sidebar-д эрх шаардсан боловч хуудас нь gate-гүй: `/kpi/report`, `/okr/report` (self scope бүгдэд).
- Sidebar-д `hr:read` | `leave:read:unit` гэсэн ч хуудас бодитоор `hr:read` шаарддаг: `/leave/calendar`, `/leave/balances` — `leave:read:unit`-тэй хэрэглэгчид ажиллахгүй.
- `guard`-гүй хуудас: `/roles/new`, `/roles/[id]/edit`, `/hr/new` — FORBIDDEN error boundary руу унана (`/forbidden` redirect биш).
- `/evaluations` — эрхгүй хэрэглэгчид FORBIDDEN-г залгиж хоосон жагсаалт харуулна; `/letters/[id]`, `/requests/[id]` эрхгүй үед 404.
- `/tasks/assigned` — цэс `tasks:assign` шаардах боловч route бүгдэд нээлттэй.
- `/settings` — эрх шалгадаггүй; restricted/compliance/quizTaker горимд товч нь далдлагдана.

### 5.4 Хүрэх замгүй / зөрчилтэй орох зам
- `/evaluations/360/result/[subjectId]` — зөвхөн мөчлөгийн дэлгэрэнгүйн "Үр дүн" товчоор; subject-ийн өөрийн үр дүнд UI-аас орох зам байхгүй (review360 дутуу).
- `/quiz/{id}/result` холбоос (`MyQuizList.tsx:121`) 404 — тийм route байхгүй (quiz ажиллахгүй хэсэг).
- `/settings/evaluation` — CLAUDE.md-д заасан боловч хуудас/карт байхгүй (`settings/` дотор `evaluation` хавтас алга).
- Archived зарлал үзэх/сэргээх UI байхгүй (announcements дутуу).
- Scoped audience-тэй crossword тор үүсгэгч targets-д ороогүй бол `/quiz` жагсаалтад харагдахгүй → тоглох route-д хүрэх зам алдагдана.
- `/vision` — briefings баримт "хуудас нь энэ жагсаалтад байхгүй, action-аар л харсан" гэсэн ч org-values баримт `/vision`-ийг `/settings` картаар орох хуудас гэж тодорхойлсон (хоёр баримтын тайлбар зөрнө; org-values-ийн тодорхойлолтыг баримтлав).
- Dead code (route биш): `RecentActivity` (dashboard), `MyQuizList`/`MyComplianceList`/`MyPracticeList`/`MyLiveSessionList`/`MyCrosswordList`/`MyWordSearchList` default wrapper-ууд (quiz), `getKpiForUser`, `getMyAckHistory`.

### 5.5 Тодорхойгүй зүйлс
- Sidebar-д `/feed`-ийн цэсийн тохиргоо feed баримтад "шалгах боломжгүй" гэсэн ч `platform.md`-ийн sidebar жагсаалтад байгаа (энэ баримт platform.md-г баримтлав).
- Quiz-taker горимд чатын widget харагдах эсэх (`GlobalChatUI` `quizTakerMode`-оос үл хамаарч render хийдэг — chat баримт).
- API route тус бүрийн нарийн эрхийн шалгалт (баримтад задлаагүй хэсгийг "Тодорхойгүй" гэж тэмдэглэв).
- Loading/error state (`loading.tsx`, `error.tsx`) — dashboard баримтад "шалгах боломжгүй".
