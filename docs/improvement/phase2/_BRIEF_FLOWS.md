# 2.6 Гол урсгалын e2e — subagent brief

Repo `D:\taskflow`, branch `improve/phase-2-tests`. Playwright, project `guard`. Апп-ын кодыг **ӨӨРЧЛӨХГҮЙ** — зөвхөн тест бичнэ.

## Орчин
- Server: `http://localhost:3001` (production build, `next start`). Playwright config-ийн `webServer` ажиллаж байгаа server-ийг дахин ашиглана, байхгүй бол асаана. **`npm run build` бүү ажиллуул.**
- DB: dev `127.0.0.1:5434/taskflow_dev` (`.env`). Production 5432-д хэзээ ч бүү хүр.
- Ажиллуулах: `node scripts/with-dev-env.mjs npx playwright test --project=guard flows --reporter=line`
  (`guard-setup` хамаарлаар бүх хэрэглэгчийн storageState-ийг `test-results/.auth/`-д үүсгэнэ, ~2 мин.)
- Тест хэрэглэгчид: `<admin|hr|manager|emp1>.<a|b>@test.local` — `tests/e2e/guard/fixtures.ts`-ийн `asUser(browser, "manager.a")` ашигла (дахин нэвтрэхгүй; Better-Auth rate limit).
- Seed: `scripts/seed-test.ts` (байгууллага А `taskflow-demo`, Б). Seed-ийг бүү ажиллуул.

## Зорилго
`tests/e2e/guard/flows/<module>.spec.ts` — модуль бүрийн **гол урсгалыг** UI-аар эхнээс нь дуустал (одоогийн ажиллагааг баримтжуулна, засахгүй):
1. **tasks:** manager.a даалгавар үүсгэж emp1.a-д оноох → emp1.a ахиц мэдээлэх → дуусгах/хянуулах → manager.a төлөвийг харах.
2. **meetings:** хурал үүсгэх → үүргийг emp1.a-д хуваарилах → emp1.a биелэлт бичиж илгээх → эрхтэй хэрэглэгч үнэлэх.
3. **leave:** emp1.a ээлжийн амралт хүсэх → hr.a (эсвэл зөвшөөрөх эрхтэй) батлах/татгалзах. Эрхийн дүрэм (10/6 сар) хүсэлтийг хаавал тэр мессежийг баталгаажуулах нь бас зөв тест.
4. **announcements:** admin.a/hr.a зарлал нийтлэх → emp1.a харах, уншсан тэмдэглэх.
5. **requests (үйлчилгээний хүсэлт):** emp1.a хүсэлт гаргах → хариуцагч төлөв шилжүүлэх.
6. **surveys:** нийтлэгдсэн судалгааг emp1.a бөглөх (эсвэл үүсгэх→нийтлэх→бөглөх).
7. **hr:** hr.a шинэ ажилтан үүсгэх (`/hr/new`) → жагсаалтад харагдах.
Боломжтой бол: letters, okr, quiz (тест өгөх). Урсгал бүрт хэдэн гол `expect` хангалттай — UI текст (Монгол)-ээр, `getByRole`/`getByLabel` давуу.

## Заавал
- **Өгөгдлийн тусгаарлалт:** үүсгэх бүх бичлэгийн гарчиг/нэрийг `E2E·` угтвартай болго (жишээ `E2E·Даалгавар 1731...`). Spec бүр `test.afterAll`-д өөрийн үүсгэсэн өгөгдлийг **SQL-ээр устга** (`postgres` пакет, `process.env.DATABASE_URL`, `tests/e2e/helpers.ts`-ийн жишээ шиг): тухайн бичлэг, хамаарах мөрүүд (FK дарааллыг schema `src/db/schema/*`-ээс шалга, CASCADE-ийг ашигла) **болон энэ ажиллуулалтад үүссэн notifications / audit_logs / feed мөрүүд** (тестийн эхний цагаас хойш, холбогдох entity id / link-ээр). Зорилго: дахин ажиллуулахад, мөн `visual.spec.ts` (тоолуур, жагсаалт) ба `access.spec.ts`-д нөлөө 0. Устгах SQL нь зөвхөн `E2E·`-тэй мөр эсвэл тэдгээрийн id-д хамаарах ёстой — seed өгөгдөлд хүрэхгүй.
- HR ажилтан үүсгэх урсгалд үүссэн users/employee_profiles/accounts г.м.-ийг бүрэн устга.
- Урсгал одоогийн алдааны улмаас дуусахгүй бол (аудитын олдвор `docs/improvement/audit/INDEX.md`) тестийг `knownBugE2E("ID")`-аар (`fixtures.ts`) тэмдэглэ, гарчигт `[known-bug ID]`. Шинэ алдаа олдвол тестийг бүү засаж апп-ыг бүү зас — эцсийн тайландаа дэлгэрэнгүй бич.
- Тест бүр бие даасан, дараалал хамааралгүй; `test.describe.configure({ mode: "serial" })` зөвхөн нэг урсгалын алхмуудад.
- Нэг тест ≤ 2 мин. Тогтворгүй sleep бүү ашигла — `expect(...).toBeVisible()` гэх мэт хүлээлт.
- Шинэ dependency, config өөрчлөлт, git commit **хориотой**. `tests/e2e/guard/flows/` болон шаардлагатай бол `tests/e2e/guard/flows/_db.ts` (SQL cleanup helper)-ээс өөр файлд бүү хүр.

## Дуусахаас өмнө
- `flows` бүхэлдээ 2 удаа дараалан ногоон (мэдэгдэж буй алдаа = expected fail).
- Дараа нь `node scripts/with-dev-env.mjs npx playwright test --project=guard visual access --reporter=line` ногоон хэвээр (өгөгдлийн нөлөөгүйг батлах).
- `npx tsc --noEmit`, `npx eslint tests/e2e/guard/flows` алдаагүй.
- Эцсийн тайлан (Монголоор, ≤25 мөр): урсгал бүрийн төлөв (pass / known-bug ID / хийгээгүй+шалтгаан), cleanup хэрхэн хийсэн, олсон шинэ алдаа.
