# Мэдэгдэж буй алдааны тестүүд

Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энэ файлыг дахин үүсгэнэ.

Нийт: 4 тест, 3 олдвор.

| ID | Төрөл | Тест | Файл |
|---|---|---|---|
| ANN-004 | unit | Q-30: units/users аудиторитай зарлал хоосон targetIds-тэй байж болохгүй | `src/lib/validators/announcements.test.ts` |
| ANN-009 | unit | Q-34: агуулга 20 000 тэмдэгтээс хэтэрвэл татгалзана | `src/lib/validators/announcements.test.ts` |
| CW-002 | unit | Q-17: хоосон утгатай draft-тай оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
| CW-002 | unit | Q-17: draft_answers NULL оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
