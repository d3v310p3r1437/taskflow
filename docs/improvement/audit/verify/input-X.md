# Шалгах олдворууд — X

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| SEC-001 | **Ноцтой** | Нэвтрэлтгүй (хуурамч cookie) дуудаж болох, эрх шалгадаггүй server action-ууд | - `src/server/actions/unit-types.ts:19` `getUnitTypes(organizationId)` — session/эрх/org шалгалтгүй, дуудагчийн org id-д итгэнэ. |
| SEC-002 | Дунд | Эрхгүй хэрэглэгчид 500 эсвэл англи хэлтэй "This page couldn't load" дэлгэц гардаг (`/forbidden` биш) | HTTP 500 — `/organizations/[id]/edit`, `/positions/new`, `/positions/[id]/edit`, `/roles/new`, `/roles/[id]/edit`, `/units/new`, `/units/[id]/edit`, `/units/typ |
| SEC-003 | Дунд | Админы хуудсууд эрхгүй ажилтанд нээгддэг (sidebar-д нуугдсан ч URL-аар) | `/units/types` (байгууллагын нэгжийн төрлийн жагсаалтыг харуулна), `/units/types/new`, `/users/new` (хэрэглэгч нэмэх форм) — зөвхөн `employee:read-own` эрхтэй ` |
| SEC-004 | **Ноцтой** | Идэвхгүй хэрэглэгч имэйлийг том үсгээр бичиж нэвтэрнэ (runtime-д нотлогдсон) — G1 AUTH-002 | `src/lib/auth/server.ts:28-42` (sign-in hook `eq(users.email, email)` — case-sensitive), Better-Auth өөрөө имэйлийг жижиг үсгээр хайдаг; `src/lib/rbac/index.ts: |
| UI-001 | Дунд | Sidebar-ын бүлгийн гарчиг тодосгол хангалтгүй (бүх хуудсанд) | `src/components/layout/sidebar.tsx` (бүлгийн гарчиг `uppercase tracking-widest` + `text-muted-foreground/50`) · **Нотолгоо:** axe color-contrast, 85 хуудас × 2  |
| UI-002 | Дунд | Брэнд өнгөтэй идэвхтэй цэс / primary товч тодосгол хангалтгүй | идэвхтэй nav `.bg-primary/10 > .leading-none.flex-1`, товч `.hover:bg-primary/90`, `.border-primary` (38+ хуудас) · **Тайлбар:** org-ийн `brand_color` (`#6366f1 |
| UI-003 | Бага | Мэдэгдлийн хонхны нэр харагдах текстээс өөр (бүх хуудсанд) | `src/components/layout/notification-bell.tsx` `button[aria-label="Мэдэгдэл"]` — дүрсэнд уншаагүйн тоо харагддаг ч accessible name-д ороогүй (WCAG 2.5.3). |
| UI-004 | Дунд | Нэргүй select / label-гүй input / нэргүй товч | `audit/a11y-light.json`-д хуудас бүрийн target (жишээ: огнооны шүүлтүүр `input[type=date]`, шүүлтүүрийн `select`) · **Санал:** 9-р үе шатанд label/aria-label; 2 |
| UI-005 | Дунд | `dark:` utility-ууд OS-ийн тохиргоог дагадаг (апп доторх toggle-ыг биш) | `src/app/globals.css` (`@custom-variant dark` байхгүй), `src/app/layout.tsx:23` (`attribute="class"`); 108 файлд 585 `dark:` class · **Нотолгоо:** эмхэтгэсэн CS |
