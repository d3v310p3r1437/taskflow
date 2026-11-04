# Модуль: audit (үйлдлийн лог)

## 1. Зорилго
Системд хийгдсэн чухал үйлдлийг (хэн, юу, хэзээ, ямар объект) `audit_logs` хүснэгтэд бичиж, `/audit-logs` хуудсанд шүүж харах, Excel-д экспортлох. Эрх: `audit:read` (default-roles + seed). Sidebar: "Үйлдлийн лог".

## 2. Үйлдлүүд
- Лог жагсаалт (50/хуудас, шүүлт: action, actor, result, search, from/to) — `audit-logs/page.tsx`, `getAuditLogs`.
- Мөр дэлгэрэнгүй (metadata, IP, объект) — `AuditLogsClient.tsx`.
- Excel экспорт (дээд 5000 мөр) — `api/audit-logs/export/route.ts`.
- Лог бичих: `writeAuditLog()` (`src/lib/audit.ts`) — ~40 файлаас дуудагдана (server action, auth hook, file download route).

## 3. Бизнесийн дүрмүүд
- Org тусгаарлалт: super-admin бол бүх org, бусад нь `getSessionOrgId()`-ээр шүүгдэнэ — `actions/audit.ts:40-48`, export `route.ts:29-41` (app-level, RLS байхгүй).
- `limit` max 200 — `actions/audit.ts:44`. Огноо `YYYY-MM-DD` regex-ээр parse, буруу бол үл тооно — `:8-12`.
- Хайлт: `ilike` actor_name эсвэл summary (`%search%`) — `:57-65`.
- Excel: `guardCell` (= + - @ -ээр эхэлбэл `'` угтвар), no-store cache — `route.ts:10-15,114`.
- `writeAuditLog` алдааг залгиж (try/catch хоосон), хэрэглэгчид гаргахгүй — `lib/audit.ts:34-36`. Дуудагчид `void` fire-and-forget.
- `result` default `success`; `failure` төрөл схемд бий.
- `getAuditLabel`/`getTargetTypeLabel` — тайлагдаагүй key-г түүхийгээр нь харуулна (fallback) — `audit-labels.ts:94,125`.
- Schema (`db/schema/audit.ts`): `actor_user_id` FK `ON DELETE SET NULL`, `actor_name` snapshot, `target_id` text, `metadata` jsonb, индекс `(organization_id, created_at)`. Org устахад cascade устна.
- Хүснэгтийг `db:push`-оор удирддаг; `scripts/create-audit-logs-table.ts` (CREATE IF NOT EXISTS) ба `check-audit-table.ts` нь гар ажиллуулдаг legacy туслах скрипт.

## 4. Төлөвийн шилжилт
Төлөвгүй. Бичлэг зөвхөн нэмэгдэнэ (append-only бодлогоор; DB түвшинд хориглоогүй). `result`: `success` (default) | `failure` (хэзээ ч бичигддэггүй).

## 5. Файлууд
- `src/db/schema/audit.ts` — схем; `src/lib/audit.ts` — `writeAuditLog`; `src/lib/audit-labels.ts` — action/target label.
- `src/server/actions/audit.ts` — `getAuditLogs`, `getAuditFilterOptions`; `src/app/api/audit-logs/export/route.ts` — Excel.
- `audit-logs/page.tsx` + `_components/AuditLogsClient.tsx` — UI (шүүлтийн мөр, хүснэгт/карт, DetailModal, пагинаци).
- `scripts/create-audit-logs-table.ts`, `scripts/check-audit-table.ts` — гар ажиллуулдаг legacy скрипт.

## 6. Өгөгдлийн хүснэгтүүд
`audit_logs(id, organization_id, actor_user_id?, actor_name?, action, target_type?, target_id?, target_label?, summary?, metadata?, result, ip_address?, created_at)`.

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `getAuditLogs` (`actions/audit.ts:29`) | шүүлттэй жагсаалт + нийт тоо | `audit:read` | super-admin бол үгүй (бүх org), бусад `getSessionOrgId()` `:40-48` | — (2 query зэрэг) | — |
| `getAuditFilterOptions` (`:105`) | actor/action сонголт | `audit:read` | super-admin бол үгүй, бусад тийм `:109-113` | — | — |
| `GET /api/audit-logs/export` | Excel (≤5000) | `audit:read` (алдаа бол 403) | super-admin бол үгүй, бусад тийм `route.ts:29-41` | — | `Cache-Control: no-store` |
| `writeAuditLog` (`lib/audit.ts:19`) | лог бичих (дотоод helper) | шалгахгүй (дуудагч шалгана) | дуудагч `organizationId` дамжуулна | — | — |

Super-admin-ийн бүх org харагдац зориуд. Export-д `targetType` шүүлт байхгүй.

## 8. Background / lazy check
Байхгүй. Лог бичилт нь дуудагч action-ы үед синхрон `void` (fire-and-forget).

## 9. Мэдэгдэл
Энэ модуль `notify` дууддаггүй. Аудитын өөрийн мэдэгдэл/анхааруулга (сэжигтэй үйлдэл) байхгүй.

## 10. Эрхийн загвар — үүрэг × эрх
Эх сурвалж: `scripts/seed.ts:134,261`, `src/lib/default-roles.ts:18`, `scripts/backfill-permissions.ts:69,98`.

| Эрх | super-admin | org-admin | Хүний нөөцийн ажилтан | Бусад |
|---|---|---|---|---|
| `audit:read` (жагсаалт, filter, export) | ✓ (`*`) | ✓ | — (seed-д алга) | — |

Нэг эрх бүх үйлдлийг хамарна. Sidebar `audit:read`-ээр шүүгдэнэ (`sidebar.tsx:85`). `metadata`-г эрхээр ялгаж нуудаггүй.

## 11. Хэрэглэгчийн урсгалууд
**Лог харах:** sidebar "Үйлдлийн лог" → `/audit-logs` (эрхгүй бол `/forbidden`) → `getAuditLogs` + `getAuditFilterOptions` → шүүлт (search Enter-ээр, actor/action/result select, огноо) URL query-г шинэчилж server-д дахин ачаална → мөр дарвал `DetailModal` (metadata, IP, объект).

**Экспорт:** "Excel" холбоос → `GET /api/audit-logs/export?<одоогийн шүүлт>` → ≤5000 мөр xlsx.

**Лог үүсэх:** аливаа action `void writeAuditLog({...})` → insert (алдаа залгигдана).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/audit-logs` | үйлдлийн бүртгэл харах | цаг, хэн, үйлдэл, объект, дүгнэлт, үр дүн, IP, metadata | шүүх, хайх, хуудаслах (50/хуудас), дэлгэрэнгүй modal, Excel | `audit:read` (super-admin бүх org, бусад өөрийн org) | sidebar "Үйлдлийн лог" |

Mobile: `DataCardField` карт горим. Skeleton байхгүй (server render).

## 13. Бусад модультай хамаарал
Auth hook (`auth.login`/`auth.logout`), HR, tasks, meetings, announcements, roles, files, quiz, OKR, 360, KPI гэх мэт 30+ action файл. Sidebar permission gate.

## 14. Хэрэгжилтийн байдал
- Лог бичих/унших/шүүх/Excel — **бүрэн**.
- IP хаяг — **хэрэгжээгүй** (багана бий, үргэлж null).
- Failure/login_failed бүртгэл — **хэрэгжээгүй** (label/схем бий, бичигч байхгүй).
- Label хамрах хүрээ — **хэсэгчлэн** (~110 action label-гүй).
- Retention/append-only хамгаалалт, `targetType` UI шүүлт — **байхгүй**.

## 15. Анзаарсан асуудлууд
| # | Түвшин | Асуудал | Байршил |
|---|---|---|---|
| 1 | Дунд | `ip_address` үргэлж `null` бичигдэнэ (`ipAddress: null` хатуу), UI/Excel-д "IP хаяг" баганатай ч хоосон. Header-ээс (`x-forwarded-for`) авах хэрэгтэй. | `lib/audit.ts:32` |
| 2 | Дунд | Аудит бичилт алдахад нам гүмхэн алгасдаг — мониторинг/лог байхгүй (`catch {}`). Дор хаяж `console.error`. Мөн ихэнх `void writeAuditLog` нь мутацийн транзакцаас гадуур тул мутаци амжилттай, лог алдагдах боломжтой. | `lib/audit.ts:34` |
| 3 | Дунд | Label бүртгэл хоцрогдсон: ашиглагдаж буй ~110 action (badge, crossword, quiz, okr, review_*, kpi, folder/file.*, letter, survey, wordsearch, user.password_*, leave.auto_return…) `AUDIT_LABELS`-д байхгүй, UI-д түүхий key (`quiz.published`) харагдана. target type-д ч мөн адил. Шийдэл: action key-ээс label-г нэг газраас үүсгэх эсвэл тест (бүх ашигласан key-д label байгаа эсэх). | `audit-labels.ts` |
| 4 | Дунд | `auth.login_failed` label байгаа ч хаана ч бичигддэггүй; `result: "failure"` хаана ч ашиглагддаггүй → "Амжилтгүй" шүүлт үргэлж хоосон. Бүтэлгүй нэвтрэлт/эрхгүй оролдлого (FORBIDDEN) бүртгэгддэггүй. | `lib/auth/server.ts` |
| 5 | Бага | `getAuditLogs` `targetType` шүүлт дэмждэг ч page/UI дамжуулдаггүй (мөн export-д байхгүй). | `audit-logs/page.tsx:25-34` |
| 6 | Бага | Хайлт `%`/`_` wildcard escape хийдэггүй; `ilike '%…%'` индексгүй → том хүснэгтэд удаан. `count(*)` + offset пагинаци хүснэгт томрохад удаашрана (keyset/`pg_trgm` санал). | `actions/audit.ts:57-95` |
| 7 | Бага | Retention/архивын бодлого байхгүй, хүснэгт хязгааргүй өснө; хэрэглэгч/org устахад cascade-ээр лог устна (org). Append-only баталгаа (UPDATE/DELETE хориглох trigger/эрх) байхгүй. | `db/schema/audit.ts` |
| 8 | Бага | Super-admin нь org-ыг нь `audit_logs.organization_id NOT NULL`-тай тул org-гүй (global) үйлдэл бүртгэх боломжгүй; super-admin үзэх үед org нэр багана харагдахгүй. | schema |
| 9 | Бага | Export 5000 мөрөөр чимээгүй таслагдана (хэрэглэгчид мэдэгдэхгүй), `targetType`/`metadata` багана байхгүй; бүгдийг санах ойд бэлддэг. Export өөрөө audit-д бүртгэгддэггүй (нууцлал: хэн экспортолсон). | `export/route.ts:68` |
| 10 | Бага | Хоёр parseDay давхардсан (action + route) → shared util; filter логик давхардсан (route vs action). | `actions/audit.ts`, `route.ts` |
| 11 | Мэдээлэл | `metadata`-д нууц/PII орох эрсдэл — дуудагч бүрд хяналтгүй (password_changed нь нууц үг хадгалахгүй гэж баталгаажсан, бусад нь шалгаагүй). | дуудагчид |

## 16. Уншсан файлууд
- [x] scripts/check-audit-table.ts
- [x] scripts/create-audit-logs-table.ts
- [x] src/app/(app)/(guarded)/audit-logs/_components/AuditLogsClient.tsx
- [x] src/app/(app)/(guarded)/audit-logs/page.tsx
- [x] src/app/api/audit-logs/export/route.ts
- [x] src/db/schema/audit.ts
- [x] src/lib/audit-labels.ts
- [x] src/lib/audit.ts
- [x] src/server/actions/audit.ts

