# Мэдэгдэж буй алдааны тестүүд

Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энэ файлыг дахин үүсгэнэ.

Нийт: 7 тест, 2 олдвор.

| ID | Төрөл | Тест | Файл |
|---|---|---|---|
| PLAT-003 | unit | tasks.ts#collectDescendantUnitIds calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | unit-types.ts#getUnitTypes calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | tasks.ts#getOverdueTasks calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | tasks.ts#checkDueSoonNotifications calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | badges-auto.ts#checkBadgesDaily calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | leave-auto.ts#checkLeaveReturns calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | feed-auto.ts#checkAutoFeedPosts calls a session/permission guard | `tests/unit/static-guards.test.ts` |
