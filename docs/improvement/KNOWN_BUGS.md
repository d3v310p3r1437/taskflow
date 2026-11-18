# Мэдэгдэж буй алдааны тестүүд

Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энэ файлыг дахин үүсгэнэ.

Нийт: 10 тест, 9 олдвор.

| ID | Төрөл | Тест | Файл |
|---|---|---|---|
| ANN-004 | unit | Q-30: units/users аудиторитай зарлал хоосон targetIds-тэй байж болохгүй | `src/lib/validators/announcements.test.ts` |
| ANN-009 | unit | Q-34: агуулга 20 000 тэмдэгтээс хэтэрвэл татгалзана | `src/lib/validators/announcements.test.ts` |
| BADGE-001 | unit | босго 0 tier бүх ажилтанд олгогдохгүй байх ёстой (босго ≥1) | `src/lib/badges/tier-decision.test.ts` |
| CW-002 | unit | Q-17: хоосон утгатай draft-тай оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
| CW-002 | unit | Q-17: draft_answers NULL оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
| EVAL-002 | unit | Q-07: completed үнэлгээг дахин эцэслэхийг хаана (reopen-оор л) | `src/lib/evaluations/transitions.test.ts` |
| EVAL-004 | unit | Q-06: Анхаарал шаардсан = оноо <60 (эрэмбийн сүүл биш) | `src/lib/evaluations/transitions.test.ts` |
| EVAL-005 | unit | Q-07: self хүлээлгүй (initiated) шууд эцэслэхгүй | `src/lib/evaluations/transitions.test.ts` |
| KPI-001 | unit | Q-09: нийт оноонд KPI бүр дээд тал нь 120% | `src/lib/kpi/assemble.test.ts` |
| R360-003 | unit | Q-15: текстийн хаалганд менежер тоологдохгүй (нэргүй бүлгийн доод хязгаар 3) | `src/lib/review/gates.test.ts` |
