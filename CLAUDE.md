# TaskFlow — Project Context for Claude Code

## Communication
Always respond to the user in Mongolian (Cyrillic). Plans, explanations, questions, and summaries must be in Mongolian; code, file names, and technical identifiers stay in English.

## What this is
TaskFlow is a multi-tenant organizational performance management platform.
It covers the full cycle: planning → task assignment → execution tracking →
fulfillment reporting → evaluation. Organizations register, define their org
structure (units/branches with hierarchy), register employees, assign them to
units/positions, then manage plans, KPIs, tasks, and evaluations.

Scale target: ~10 organizations, ~200 concurrent users.

## Tech stack (fixed — do not substitute without asking)
- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS v4 + shadcn/ui
- next-themes (dark / light / system)
- Drizzle ORM
- PostgreSQL 16 (single shared DB; multi-tenant via organization_id + Row-Level Security)
- Better-Auth (auth + RBAC + multi-tenant)
- Zod for validation
- lucide-react for icons

## Architecture principles
- Multi-tenancy: shared schema. Every core table has organization_id. Enforce
  tenant isolation with Postgres Row-Level Security (RLS), not only app-level filtering.
- Business logic lives in Server Actions / a service layer. Validate ALL input with Zod.
  Check permissions in every Server Action (defense in depth on top of RLS).
- Prefer React Server Components; minimize client-side JS.
- End-to-end type safety (Drizzle inferred types + Zod schemas).

## Theming & design (UX is a top priority)
- Three theme modes via next-themes: dark / light / system; persist the user's choice.
- All colors via design tokens (CSS variables). One source → both modes.
- Per-organization branding (white-label): each org has brand_color + logo_url.
  After login the (app) layout injects per-mode brand colors (`--brand-light/--brand-dark`,
  derived in `src/lib/theme/brand.ts` to ≥4.5:1 on each mode's background) and
  `[data-brand]` maps them to `--primary`/`--ring` (D-32). Brand affects primary only
  (buttons, active nav, progress bars, links); neutral/background colors stay from the
  dark/light system to preserve contrast.
- Layout: collapsible left sidebar (modules) + top header (search, notifications,
  theme toggle, profile, org logo). Breadcrumbs for location.
- Phones (below `md`): no sidebar. `components/layout/mobile/`: bottom bar (Нүүр, 2 module tabs, ＋, Цэс), quick actions, full-screen
  menu; rules in `src/lib/navigation/mobile.ts` (pure). `loadInbox` (`src/lib/inbox/load.ts`) feeds «Танаас хүлээж буй»: a module where
  somebody must act adds a source there. Full height = `dvh`, never `100vh`; `<main>` padding is `p-4 md:p-6`.
- PWA (`src/lib/pwa/`, `src/components/pwa/`, `public/sw.js`): the service worker stores ONLY `offline.html`, never pages or API answers (personal data). Install UI shows only on HTTPS. `/api/version` + `BUILD_ID` drive the «шинэ хувилбар» notice.
- Push (`src/lib/push/`): `notify*` also calls `sendPush`. A notification's `title` appears on locked phones: never put names, chat text or health data in it. A new notification type = check `categoryOf` in `rules.ts`. Off until `VAPID_*` env is set.
- In-app QR reader (`/attendance/scan`, `src/lib/attendance/scan.ts`, `jsqr`): frames are read on the phone, never sent. The scanned address is never followed, only its `o` and `t` values. `Permissions-Policy` allows `camera=(self)`. Anything that needs the camera hides behind `useCameraSupported()` (HTTPS or localhost only).
- UX states: skeleton loading, empty states, error states, toast on actions,
  confirm dialogs for destructive/important actions, subtle micro-interactions.
- Responsive (desktop → tablet → mobile). Accessible (keyboard nav, WCAG contrast,
  screen reader support).
- All user-facing text is in Mongolian (Cyrillic). Use a font with good Cyrillic
  support (e.g. Inter or Geist).

## Folder structure
```
src/
  app/(auth)/                          # login, etc.
  app/(dashboard)/
    organizations/ units/ users/ roles/ plans/ tasks/ evaluations/ reports/
  app/api/                             # only if needed
  components/ui/                       # shadcn/ui
  components/shared/                   # reusable
  db/schema/ db/migrations/ db/index.ts
  lib/auth/ lib/rbac/ lib/validators/
  server/actions/                      # Server Actions (business logic)
  types/
```

## Data model (full)
Common to core tables: id (uuid PK), created_at, updated_at.
Core tables carry organization_id (FK).

Foundation:
- organizations(id, name, register_no, logo_url, brand_color, is_active)
- org_units(id, organization_id, parent_id[self-ref hierarchy], name, code,
  type[branch|department|division|office|team], order_index, is_active)
- positions(id, organization_id, name, description)
- users(id, organization_id, last_name, first_name, register_no[personal national id],
  phone, email, avatar_url, password_hash, email_verified, is_active, last_login_at)
- user_org_units(id, user_id, org_unit_id, position_id, is_primary, is_manager)  [M:N]

RBAC:
- roles(id, organization_id?, name, description, is_system)
- permissions(id, key, description)
- role_permissions(role_id, permission_id)
- user_roles(user_id, role_id, org_unit_id?[scoped permission])

Planning:
- plans(id, organization_id, org_unit_id?, title, description,
  period_type[yearly|quarterly|monthly], period_year, period_quarter?, period_month?,
  start_date, end_date, status[draft|active|closed], uses_weighting[bool,default false],
  created_by)
  NOTE: No hard delete. Status transitions: draft→active→closed only.
- plan_items(id, plan_id, parent_id?, title, description,
  baseline?[text — current state], target_description?[text — desired outcome],
  target_value?[numeric, optional], unit_of_measure?,
  weight[numeric,default 0], order_index, status[not_started|in_progress|done],
  owner_id?[FK→users], due_date?)
  NOTE: baseline+target_description are the primary goal descriptors (text).
  target_value+unit_of_measure are optional numeric targets. Fulfillment auto-calc
  (actual/target) only applies when target_value is set; otherwise % is manual.
- plan_item_collaborators(id, plan_item_id[FK→plan_items CASCADE], user_id[FK→users CASCADE], created_at)
  UNIQUE(plan_item_id, user_id). One primary owner (owner_id) + multiple collaborators per item.
  owner_id and collaborator user_id are mutually exclusive — server filters owner out on save.

Meetings (Хурлын үүрэг модуль — Үе 1):
- meetings(id, organization_id, title, meeting_date, meeting_no?[free text], note?,
  created_by, created_at, updated_at)
  Mirrors migration 0012. No hard delete. Edit = title/date/no/note only.
- meeting_assignments(id, organization_id, meeting_id→meetings CASCADE, content[text],
  due_date?, created_by, created_at, updated_at)
- meeting_assignment_targets(id, organization_id, assignment_id→meeting_assignments CASCADE,
  assignee_user_id→users, source_type["position"|"user"], source_position_id→positions?,
  status["assigned"|"submitted"|"approved"|"evaluated" default assigned],
  fulfillment_text?, submitted_at?, approved_at?,
  score[int 0-100]?, eval_note?, evaluated_by?, evaluated_at?, created_at, updated_at)
  UNIQUE(assignment_id, assignee_user_id) — one target per person per assignment.
- Permissions: meeting:manage (үүсгэх/хуваарилах/засах), meeting:evaluate (үнэлэх, Үе 2).
  Both given to org-admin. Seed: idempotent onConflictDoNothing.
- Position→user snapshot: resolve via userOrgUnits JOIN orgUnits WHERE organizationId +
  users.isActive=true. source_position_id хадгалж мөшгих. Хүн солигдсон ч target хэвээр.
- Deduplication: Map<userId, entry> + onConflictDoNothing on insert.
- Actions in server/actions/meetings.ts: createMeeting, updateMeeting, addAssignment,
  updateAssignment, getMeetings, getMeetingById, getOrgPositions, getOrgActiveUsers.
- Sidebar nav: /meetings "Хурлын үүрэг" (no permission — page filters internally).

Execution:
- tasks(id, organization_id, org_unit_id?, plan_item_id?, meeting_id?[FK→meetings],
  parent_task_id?, title, description, assigned_to, assigned_by,
  priority[low|medium|high|urgent], status[todo|in_progress|review|done|cancelled],
  due_date?, started_at?, completed_at?, progress_percent)
  meeting_id nullable — meeting tasks and standalone tasks share this table.
  Tasks with meeting_id auto-qualify as "director tasks" for composite scoring.
- task_progress(id, task_id, reported_by, progress_percent, note, reported_at)
- fulfillments(id, plan_item_id, actual_value?, percentage, note, reported_by,
  reported_at, status[draft|submitted|approved|rejected])

Evaluation:
- evaluations(id, organization_id, target_type[plan|plan_item|task|fulfillment|user],
  target_id, evaluator_id, evaluation_type[self|manager], score, max_score,
  score_percentage, comment, status[draft|final], evaluated_at)
  NOTE: Two evaluation types per target — self (owner gives it) and manager (evaluations:create required).
  UNIQUE constraint: (target_type, target_id, evaluation_type) — exactly one self + one manager per target.
  Upsert: self type checks owner; manager type checks evaluations:create permission.
  evaluator_id tracks the last person who wrote/updated that evaluation.

Evaluation config (per-org, RM-01b; no seed — code defaults until the org saves its own):
- evaluation_criteria(id, organization_id, key[plan_fulfillment|meeting_assignments],
  weight[numeric, org-total must=100], order_index)
  UNIQUE(organization_id, key). Ankhdag: 70%/30%.
- grade_scale(id, organization_id, grade[A|B|C|D|F], min_score, max_score)
  UNIQUE(organization_id, grade). Ankhdag: A:90-100, B:80-89, C:70-79, D:60-69, F:0-59.
  Composite score (src/lib/evaluations/composite.ts) = suggestion only; frozen in
  performance_evaluations.reference_snapshot at finalize; final score deviating >10 needs a comment.
  Permissions: evaluation-config:read / evaluation-config:update (org-admin+super-admin only).
  Settings UI: /settings/evaluation — weight sum=100 validation, overlap=error, gap=warning.
  Director tasks auto-calc (6D-2): done/(total-cancelled) tasks per user × 100%.

Modules (RM-23):
- organization_modules(id, organization_id, module_key, is_enabled, updated_by, created_at, updated_at)
  UNIQUE(organization_id, module_key). No row = enabled. 27 toggleable modules in
  src/lib/modules/registry.ts; core (dashboard, org structure, users, roles, settings, notifications,
  audit, my-profile, hr, delegation, holidays) is never toggled. Only super-admin switches
  (organizations:modules); disabled = hidden + frozen, data kept.
  Creating an org offers starting sets (`src/lib/modules/presets.ts`); only switched-off modules get a row.

Attendance (MP-01, module `attendance`; design docs/improvement/MP01_ATTENDANCE_DESIGN.md):
- attendance_settings(org 1 row; defaults 09:00–18:00 Mon–Fri when no row, grace, qr_only, methods, qr_secret),
  attendance_punches(user_id, punched_at, direction, source[web|qr|import|correction|device]; UNIQUE(user_id,punched_at,source)),
  attendance_device_users, attendance_import_batches, attendance_corrections(pending|approved|rejected).
  Only raw punches are stored; day status is computed on read (src/lib/attendance/day-status.ts, loadAttendance).
  Approved corrections are applied by the loader (no correction punches inserted). QR token = HMAC, 30 s window.
- Permissions: attendance:manage, attendance:manage:unit, attendance:kiosk (org-admin only by default; orgs grant
  manage(:unit) to HR/manager roles). KPI `attendance` metric = real attended days when the module is on and the period starts on/after the org's first punch (else schedule count).
- Known limits: logged-out QR scan loses the token (login ignores redirect); a QR forwarded within ~60 s works for
  another logged-in employee of the same org (phase 2: GPS/IP).

Business trips (MP-17, module `trips`; plan docs/improvement/MP17_TRIPS_PLAN.md):
- business_trips(requested_by, destination, purpose, start/end_date, transport, cost_amount? [record only],
  status[pending|approved|rejected|cancelled|reported], review/cancel/report fields), business_trip_members
  UNIQUE(trip_id,user_id), business_trip_attachments. Logic: src/lib/trips/ (rules.ts pure, core.ts, scope.ts).
- One person never has two overlapping pending/approved/reported trips. Holders of the approving right
  decide own trips too (audit `ownTrip`), plain employees never; `trip:manage:unit` decides only when EVERY member is in scope (sees it when any is).
- Approved/reported trips turn work days into «Томилолттой» (ТО) in attendance, counted as attended by KPI, also when
  the module is off. Holiday and leave win over a trip. Files only via /api/trips/attachments/[id].

Policies (MP-18, module `policies`; plan docs/improvement/MP18_POLICIES_PLAN.md):
- policies(title, code? unique per org, category?, status[draft|active|archived], ack_days), policy_versions(version_no, body?, file_url?,
  effective_date, requires_ack, published_at; UNIQUE(policy_id,version_no); one unpublished draft per policy; published = never edited),
  policy_targets(all|unit|position, include_subunits), policy_acks UNIQUE(version_id,user_id). Logic: src/lib/policies/ (ack-state.ts, audience.ts pure, core.ts, scope.ts).
- The version in force and each person's status/deadline are computed on read. An ack counts for later versions with requires_ack=false.
  Audience is dynamic; saving targets keeps the rows that stay (created_at drives the deadline). Files only via /api/policies/versions/[id]/file.
- Permissions: policy:manage, policy:report(:unit) (org-admin only by default). Everyone else sees only active policies that target them.

Citizens' petitions (MP-19, module `petitions`; plan docs/improvement/MP19_PETITIONS_PLAN.md):
- petitions(seq_year+seq_no unique per org → `ӨГ-2026-0001`, kind, channel, topic_id?, subject, body, citizen_name/phone/address?, received_at, due_date, original_due_date,
  status[new|assigned|in_progress|answered|closed|rejected], org_unit_id?, assignee_id?, subject_user_id?, answer fields), petition_events (append-only history),
  petition_attachments(stage petition|answer), petition_topics, petition_settings(org 1 row; no row = the registrar types the deadline). Logic: src/lib/petitions/.
- Citizen data and scans reach only petition:manage, the registering clerk and the assignee (`redactPersonal` in core); never lists, report, Excel, notifications or audit rows.
  The mentioned employee (subject_user_id) is never the assignee (DB CHECK) and nobody decides a petition about themselves. Files only via /api/petitions/attachments/[id].
- Permissions: petition:register, petition:manage(:unit) (org-admin only by default). Overdue / due-soon is computed on read.

Safety reports (MP-22 part A, module `safety`; plan docs/improvement/MP22_SAFETY_PLAN.md):
- hse_reports(seq_year+seq_no unique per org → `ХБ-2026-0001`, kind[unsafe_condition|unsafe_act|near_miss|accident|poisoning], severity = risk level[low|medium|high|critical],
  status[new|investigating|action_required|closed|rejected], occurred_on, occurred_time?, hide_reporter, investigator_id?, findings), hse_injuries(degree[light|severe|fatal], lost_days),
  hse_actions[open|done|returned|verified|cancelled], hse_photos, hse_events. Logic: src/lib/safety/ (rules.ts, summary.ts pure, core.ts, scope.ts).
- Labels, categories and deadlines come from the OSH law, Government resolution 269/2015 and MNS ISO 45001: read docs/improvement/MP22_SAFETY_TERMS.md before changing any wording.
- A hidden reporter's name reaches nobody else, not even admins; injuries reach only hse:manage and the investigator. An action is verified by someone other than its assignee.
  An accident or poisoning is never rejected; closed is final. Photos only via /api/safety/photos/[photoId]. Permission prefix `hse:` (`safety:` belongs to briefings).
- Inspections (part B, src/lib/safety/inspections.ts, inspection-rules.ts): hse_checklists + hse_checklist_items (written by each org; never ship "official" questions), hse_inspections[draft|finished],
  hse_inspection_answers (question copied at start; answer yes|no|na, "no" needs a note; action_id). Finished is final. All actions of one inspection hang on ONE hse_report. Permission `hse:inspect`.

Cross-cutting:
- attachments(id, organization_id, entity_type, entity_id, file_name, file_url,
  file_size, mime_type, uploaded_by)
- comments(id, organization_id, entity_type, entity_id, author_id, body)
- notifications(id, organization_id, user_id, type, title, body, link, is_read)
- audit_logs(id, organization_id, user_id, action, entity_type, entity_id,
  metadata[jsonb], ip_address)

## Conventions
- DB tables/columns: snake_case. TS variables/functions: camelCase. Components: PascalCase.
- UUID primary keys. Timestamps with time zone.
- All user-facing strings in Mongolian.
- Keep Server Actions small, typed, single-concern.
- Never bypass RLS or permission checks.
- Every action of a toggleable module calls `requireModule` (or checks that module's permission); a new module = a row in `src/lib/modules/registry.ts` (static test `tests/unit/module-guards.test.ts`).
## Component & maintainability conventions
- Three layers: components/ui (shadcn primitives) → components/shared (reusable
  composed: DataTable, PageHeader, FormField, ConfirmDialog, EmptyState, StatusBadge,
  LoadingSkeleton) → feature components inside each module.
- Build the shared building blocks first; every module reuses them.
- Feature-based structure: colocate each module's components, server actions,
  validators, and types so modules are self-contained.
- Every Server Action follows the same shape: validate (Zod) → authorize (RBAC guard)
  → mutate (Drizzle) → revalidate. No inline permission checks — use a requirePermission() helper.
- Zod schemas are the single source of truth for validation + types, shared between
  client forms and server actions.
- All styling via design tokens / CSS variables; never hardcode colors.
- Reuse one consistent CRUD pattern (table + form + actions) for every entity.
- Keep components and actions small and single-purpose; use barrel exports per feature.

## Validation conventions (enforced project-wide)

### Zod schemas
- Import shared messages from `@/lib/validators/messages` (`m.required`, `m.email`, etc.).
  Every rule must have a Mongolian message — no silent failures.
- Use `z.coerce.number()` (never `z.number()`) for numeric fields.
  HTML inputs and FormData always pass strings; coerce handles both sides.
- Use `z.output<typeof schema>` (not `z.infer`) as the `useForm<T>` generic type
  so TypeScript sees the post-coercion type (e.g. `number`, not `unknown`).
- When `zodResolver` is passed a schema with coerce fields, cast it:
  `resolver: zodResolver(schema) as Resolver<OutputType>`
  This is safe — `handleSubmit` always delivers the output type to `onSubmit`.
- Separate client-safe schema (`orgFormSchema`) from server-extended schema
  (`orgCreateSchema`) when extra server-only fields (slug, logoUrl) are needed.

### Inline field errors
- `FormField` reads `errors[name]` from `useFormContext()` automatically —
  just wrap every input in `<FormField name="…">` and errors appear inline.
- react-hook-form validates on submit by default; errors clear on field change.

### Server action errors → field errors
- `ActionResult` type: `{ ok: false; error: string; fieldErrors?: Record<string, string> }`
- Server actions call `zodFieldErrors(parsed.error.issues)` and include it in the result.
- Forms handle it:
  ```ts
  if (!result.ok) {
    if (result.fieldErrors) {
      for (const [field, msg] of Object.entries(result.fieldErrors)) {
        form.setError(field as keyof FormValues, { message: msg });
      }
    }
    setServerError(result.error); // fallback general message
  }
  ```
- Import `zodFieldErrors` from `@/server/actions/types` (defined once, reused everywhere).

## Permission UX principle (enforced project-wide)
UI hides what the user lacks permission for (menus, buttons), AND the server enforces
permissions regardless — `requirePermission()` stays in every server action.
- Sidebar nav items: each item declares a `permission` key; `usePermissions()` filters them.
- Action buttons (New, Edit, Delete): wrapped in `<PermissionGate permission="…">` or guarded
  via `usePermissions()` in client table components.
- On FORBIDDEN: pages call `await guard(fetchData())` which redirects to `/forbidden` — a
  friendly Mongolian "Хандах эрхгүй" page with a link back to dashboard. Never show a raw error.
- `forbidden()` from next/navigation is experimental in Next.js 15.x — do NOT use it. Use
  `guard()` + `redirect("/forbidden")` instead.
- Permissions context: `getMyPermissions()` is called once in the app layout (server), passed to
  `<PermissionsProvider>` (client). Components read it via `usePermissions()` / `useHasPermission(key)`
  / `<PermissionGate>` — no per-page permission fetching needed for UI purposes.
- Super-admins receive `["*"]` which matches every permission check in the provider.

## Хийгдсэн ажлууд
- Phase 0: project scaffold, DB + Drizzle, Better-Auth login,
  multi-tenant RLS, theme provider (dark/light/system), per-org brand injection.
- Phase 1: organizations, org structure (hierarchy tree), branding.
- Phase 2: users, positions, unit types, RBAC (roles + permissions).
- Дизайн систем: shared components (DataTable, PageHeader, FormField, ConfirmDialog,
  EmptyState, StatusBadge, LoadingSkeleton), layout (sidebar + header),
  PermissionsProvider, design tokens.
- HR модуль: employee profiles (7-tab detail), change requests,
  HR dashboard (Phase 1–3), notifications.
- Tasks модуль: standalone tasks, assignment, progress tracking,
  unit/my/assigned views.
- Хурлын үүрэг модуль (Үе 1): хурал үүсгэх, үүрэг хуваарилах (албан тушаал/хүнээр),
  position→user snapshot, UNIQUE dedup, notify бүх үйлдэлд.
- Хурлын үүрэг модуль (Үе 2): биелэлт бичих/засах, мэргэжилтэнд даатгах, submit (Зөвшөөрөх),
  үнэлгээ 0–100% (meeting:evaluate), 1-удаагийн re-edit (editAllowed), үнэлгээ хүчингүй болгох,
  нэгдсэн оноо (calcAssignmentScore), formatDate/formatDateTime стандарт (src/lib/utils/format.ts).
- Claude агентууд: .claude/agents/ тохиргоо.
- Төлөвлөгөөний модуль (RM-01a): /plans — plans/plan_items/plan_item_collaborators/fulfillments (+reviewed_by/at,
  review_note), plan:manage / plan:manage:unit, биелэлт draft→submitted→approved|rejected (зорилтод нэг нээлттэй тайлан).
- Нэгдсэн оноо (RM-01b): /settings/evaluation — evaluation_criteria (жин, анхдагч 70/30) + grade_scale (A–F),
  санал оноо (src/lib/evaluations/composite.ts) эцсийн оноог урьдчилан бөглөнө, >10 зөрвөл тайлбар заавал.
- Бусад модулиуд (кодонд бүрэн): чөлөө/ээлжийн амралт (/leave — 99-р зүйлийн эрх, хүсэлт→батлах, үлдэгдэл,
  календарь, баяр), зарлал (/announcements — чиглүүлэх, уншсан, хавсралт, пин, reaction), OKR, KPI, 360° үнэлгээ,
  тест/live тест/дадлага, судалгаа, үг олдог (уралдаант, үг цуглуулах + оролцогчид/сануулах), үгийн сүлжээ, цол,
  чат, feed, захидал, хүсэлт, файл, ажлын хуваарь, аудит лог. Явц: docs/improvement/PROGRESS.md.
- Модулийн тохиргоо (RM-23): байгууллага бүрт 27 модулийг супер админ асаах/унтраах (`organization_modules`, мөр байхгүй = асаалттай), /organizations/[id]/modules, /settings/modules (харах). Бэлтгэл: docs/improvement/PRODUCTION_ROLLOUT_rm23.md.
- Ирц / цаг бүртгэл (MP-01, RM-02, 23-р модуль `attendance`): вэб товч + эргэдэг QR kiosk + төхөөрөмжийн CSV/xlsx импорт,
  засварын хүсэлт, сарын табель + Excel, KPI `attendance` бодит өгөгдлөөр. Production-д 2026-12-22
  хэрэгжсэн: docs/improvement/PRODUCTION_ROLLOUT_mp01.md.

- Албан томилолт (MP-17, модуль `trips`): хүсэлт → батлах → тайлан (хавсралттай), ирцэд «Томилолттой». Production: docs/improvement/PRODUCTION_ROLLOUT_mp17.md.
- Дүрэм, журмын сан (MP-18, модуль `policies`): хувилбар, хамрах хүрээ, танилцсан баталгаа, тайлан/Excel/сануулга. Production: docs/improvement/PRODUCTION_ROLLOUT_mp18.md.
- Иргэдийн өргөдөл, гомдол (MP-19, модуль `petitions`): дугаар, хугацаа, хариуцагч, хариу, тайлан/Excel. Production: docs/improvement/PRODUCTION_ROLLOUT_mp19.md.
- ХАБЭА: зөрчил, осол (MP-22 А хэсэг, модуль `safety`): мэдээлэх, судлан бүртгэх, залруулах арга хэмжээ, тайлан/Excel. Production: docs/improvement/PRODUCTION_ROLLOUT_mp22a.md. Б хэсэг: хяналтын хуудас, үзлэг (PRODUCTION_ROLLOUT_mp22b.md).
- Утасны харагдац (PWA 1-р үе): доод мөр, ＋ түргэн үйлдэл, «Танаас хүлээж буй». Дараагийн үеүд: docs/improvement/PWA_MOBILE_PLAN.md.

## Дараагийн ажил (хийгдэх)
- PWA (docs/improvement/PWA_MOBILE_PLAN.md): код нь бэлэн; HTTPS, домэйн, VAPID түлхүүр, жинхэнэ утсан дээрх шалгалт үлдсэн.
- ROADMAP (docs/improvement/ROADMAP.md)-д үлдсэн: RM-16 backup-ийн гадаад хуулбар (⏸ хойшилсон 2026-12-16 —
  хадгалах газар тодорхойгүй), RM-06 antivirus, RM-11 хойшилсон major шинэчлэл.
- Шинэ ажил хэрэглэгчийн шууд бичсэн саналаас ирнэ (тэмдэглээд одоогийн ажлын дараа дарааллаар нь хийнэ).

Ask before adding new dependencies or making architectural changes.

## Additional conventions (from project practice)

### Styling
- Use theme tokens only (docs/improvement/THEME_TOKENS.md): status `success|warning|danger|info`
  each with `-foreground` (text on fill), `-subtle` (tinted bg), `-emphasis` (colored text);
  categorical/chart `chart-1..8`; `star`; `overlay` (modal backdrop). Badge = `bg-X-subtle text-X-emphasis`.
- Tailwind palette classes (`bg-green-100`), `text-white`/`bg-black` and hex colors are NOT allowed in
  new code: `tests/unit/theme-guard.test.ts` only lets the per-file count go down. Arbitrary
  values (`bg-[hsl(...)]`) are FORBIDDEN.
- `dark:` follows the next-themes `.dark` class (`@custom-variant dark`); tokens already switch per
  mode, so `dark:` is rarely needed. Charts: `"hsl(var(--chart-N))"` + `CHART_TOOLTIP_STYLE`
  (`src/lib/theme/chart.ts`) — no `useTheme`/`mounted` color switching.
- Token values are contrast-tested (`tests/unit/theme-contrast.test.ts`, ≥4.5:1 text, ≥3:1 charts).

### Date / DateTime formatting (system-wide standard)
- All formatting goes through `src/lib/utils/format.ts` — never inline `Intl.DateTimeFormat` or manual string manipulation.
- `formatDate(value: string | Date)` → `"yyyy-MM-dd"` — use for date-only fields (meeting_date, due_date, birthdate).
- `formatDateTime(value: string | Date | null | undefined)` → `"yyyy-MM-dd HH:mm:ss"` — use for timestamps (created_at, submitted_at, evaluated_at, etc.).
- PostgreSQL `date` strings are sliced directly to avoid UTC shift; `timestamp` values are converted to local time.

### z.output vs z.infer
- Always use `z.output<typeof schema>` (not `z.infer`) everywhere — forms, server
  actions, and validator files alike. Coerce fields produce `number`, not `unknown`,
  only in the output type.

### Server Actions
- Multi-step mutations (create + related inserts + notify + revalidate) must be
  wrapped in `db.transaction()`.
- Never trust a client-supplied `organizationId` parameter. Always read `orgId`
  from the session and verify that the target record belongs to it — defense-in-depth
  on top of RLS.
- Notifications: always include actor name; call as `void notify(...)` (fire-and-forget,
  never await).
- Seed inserts on org creation must be idempotent (`onConflictDoNothing` or prior
  existence check).
- Notify many recipients with one call: `void notifyMany({ userIds, … })` (one insert), not a loop.
- Users and organizations are never hard-deleted — deactivate (`is_active`). Task history FKs to
  `users` are RESTRICT; other modules use their own soft delete (`deleted_at` / status) — DB-004.
- Status columns have DB CHECKs generated from the `as const` lists (`statusCheck()` in the
  schema): adding a status = change the list + `db:push` (+ production SQL).
- Indexes/constraints live in the drizzle schema (`index()`, `check()`, `foreignKey({ name })`);
  `db:push` drops anything it doesn't know. A second push must report "No changes" (CI checks it).

## Working style
- Be concise. Don't explain each step in detail as you go.
- Complete the whole task, then give a short summary of what changed
  (files touched + key decisions), not a play-by-play.
- Still STOP and show me the plan before implementing, and ask before
  destructive actions or new dependencies (per the rules below).
## Сайжруулалтын ажил
Сайжруулалтын ажил `docs/improvement/PLAN.md`-ийн дагуу явагдана. Явц: `docs/improvement/PROGRESS.md`.

## Runtime & operations (verified 2026-10-22 from code)
- **Auth:** Better-Auth email+password (`src/lib/auth/server.ts`, drizzle adapter; tables users/sessions/accounts/verifications).
  Sign-in hook blocks `is_active=false` users. `src/proxy.ts` only checks the session cookie exists
  (redirect to /login) and sets `x-pathname`; real checks are server-side.
- **RBAC:** `src/lib/rbac/index.ts` — `requireSession`, `requirePermission`, `isSuperAdmin`
  (system role `super-admin`, org_id NULL). Unit-scoped permissions use `:unit` suffix keys.
  Permission list + default roles: `scripts/seed.ts`, `src/lib/default-roles.ts`.
- **Multi-tenancy (actual state):** app-level `organization_id` filtering everywhere, plus Postgres
  RLS stage 1 (D-24) on 7 tables (user_roles, roles, notifications, audit_logs, chat_messages, letters,
  annual_leave_requests) via `taskflow_app` role + `withOrg()`; stage 2/3 = phase 8b.
- **Schema management:** `npm run db:push` (drizzle-kit push from `src/db/schema`) + per-phase SQL in
  `docs/improvement/migrations/` for production (D-42). `src/db/migrations/` is stale (0014) — not the
  source of truth. Ops: `/api/health` (Docker healthcheck), JSON logs via `src/lib/log.ts`.
- **Background work:** no job queue. In-process timers (`src/lib/live-quiz-tick.ts`,
  `src/lib/wordsearch/emitter.ts`), SSE routes under `src/app/api/*/stream`, and lazy
  "check on request" functions (e.g. leave auto-return, crossword close sweep).
- **Cache:** no Redis / `unstable_cache`; `react` `cache()` per request + `revalidatePath` after mutations.
- **Email:** none (no mail library). Notifications are in-app only (`src/lib/notify.ts`).
- **File storage:** local filesystem via `src/lib/storage/` → `private/uploads` (served through
  auth-checked routes) and `public/uploads` (avatars, logos).
- **Build/deploy:** Docker single instance on the internal server (`Dockerfile`, `docker-compose.yml`,
  `DEPLOYMENT.md`). Production containers `taskflow-app` (:3000) and `taskflow-db` (127.0.0.1:5432)
  run **on this same machine** — never point `.env` at port 5432.
- **Local dev (isolated):** dev DB container `taskflow-dev-db` → `127.0.0.1:5434/taskflow_dev`
  (`.env`). Run dev server on port 3001: `npx next dev --turbopack -p 3001`.
  Seed: `npm run db:seed` (base) after `npm run db:push`.
- **Checks:** `npm run verify` (tsc → lint → vitest → build; `--e2e` adds guard e2e), or individually `npm run lint`,
  `npx tsc --noEmit`, `npm test` (vitest), `npm run test:e2e` (Playwright project `guard`, needs dev DB + :3001 build).
  CI: `.github/workflows/ci.yml` (GitHub `d3v310p3r1437/taskflow`, private). Lint baseline: `eslint-suppressions.json`.
  Known-bug tests (`knownBug()` / `knownBugE2E()`) pin audit findings; a fix turns them red → convert to a plain test.
