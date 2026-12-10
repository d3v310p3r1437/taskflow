# TaskFlow — Production deploy (дотоод сервер, Docker, нэг instance)

## Урьдчилсан бэлтгэл
1. Сервер дээр Docker + Docker Compose суусан байх.
2. `.env.production`-г бодит утгаар бөглөх:
   - `POSTGRES_PASSWORD` — хүчтэй нууц үг (доорх `DATABASE_URL`-тэй **адил**).
   - `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` — серверийн бодит хаяг (жишээ `http://192.168.1.100:3000`).
   - `BETTER_AUTH_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` — аль хэдийн үүсгэсэн. **Битгий сольж бай.**

> ⚠️ `NEXT_PUBLIC_APP_URL` нь **build үед** client bundle-д шингэдэг.
> Домэйн/IP солих бол `.env.production` засаад **дахин build** (`--build`) хийх ёстой.

## 1. Эхлүүлэх
```bash
docker compose --env-file .env.production up -d --build
```
`--env-file` нь `docker-compose.yml` доtorh `${...}` build арг-уудыг `.env.production`-оос орлуулна.

## 2. Схем үүсгэх (эхний удаа, db:push эксклюзив)
`drizzle-kit` нь production image-д ороогүй (devDependency). Серверийн **host** дээрээс
localhost-д нээлттэй DB порт руу ажиллуулна:
```bash
# Кодын хавтаст, host дээр (node + npm i хийсэн байх):
DATABASE_URL="postgresql://taskflow:<POSTGRES_PASSWORD>@localhost:5432/taskflow" npm run db:push
```
DB порт зөвхөн `127.0.0.1:5432`-д нээлттэй тул LAN/интернэтээс хандах боломжгүй.

## 3. Одоо байгаа файлуудыг volume руу суулгах (эхний удаа)
Volume-ууд эхэндээ хоосон. Локал файлуудыг container доторх volume руу хуулна:
```bash
# Нийтийн (avatars, logos — 14 файл)
docker cp public/uploads/.  taskflow-app:/app/public/uploads/
# Private (эмзэг — hr-docs, briefings, employee-photos — 4 файл)
docker cp private/uploads/.  taskflow-app:/app/private/uploads/
# Эзэмшлийг засах — restart хийхэд л хангалттай (entrypoint автомат засна):
docker compose restart app
```

> ⚠️ **Чухал — эзэмшлийн асуудал:** `docker cp` нь хуулсан дэд хавтас/файлыг
> **ROOT эзэмшилтэй** үлдээдэг. Container доторх процесс `nextjs` (uid 1001)
> хэрэглэгчээр ажилладаг тул root эзэмшилтэй хавтас руу бичиж чадахгүй →
> upload "Permission denied" болно.
>
> **Шийдэл (автомат):** container-ийн entrypoint эхлэх БҮРД `/app/public/uploads`
> ба `/app/private/uploads`-ийн эзэмшлийг `nextjs:nodejs` руу засдаг. Тиймээс
> `docker cp` хийсний дараа зүгээр л **restart** (`docker compose restart app`)
> хийхэд эзэмшил автомат зөв болно.
>
> Restart хийхгүйгээр гараар засах бол:
> ```bash
> docker exec -u root taskflow-app chown -R nextjs:nodejs /app/public/uploads /app/private/uploads
> ```

Дараа нь `uploads_backup/` (устгасан) шаардлагагүй — DB-д ашиглагдаагүй байсан.

## 4. Шалгах
- `http://<host>:3000` нээгдэж, нэвтэрч байгаа эсэх.
- Ажилтны зураг, ХАБЭА-н зураг, диплом (**hr:read** эрхтэй хэрэглэгчээр) харагдаж байгаа —
  бүгд `/uploads/...` замаар route-оор дамжин үйлчлэгдэнэ.
- `public/uploads`-д зөвхөн `avatars/` + `logos/` байх ёстой (эмзэг файл public-д байхгүй).

## Өдөр тутмын үйлдэл
```bash
docker compose --env-file .env.production up -d --build   # шинэ хувилбар deploy
docker compose logs -f app                                # log харах
docker compose down                                       # зогсоох (volume хэвээр)
```

## Backup — автоматжуулалт (өдөр тутам)

Backup нь **host дээрх script + OS scheduler**-ээр ажиллана (docker-compose-д тусдаа
backup container нэмээгүй — Windows дээр cron container нь Docker socket-ийг container-т
mount хийх шаардлагатай бөгөөд Docker Desktop дээр найдваргүй/эмзэг). Ингэснээр backup нь
host файлын систем дээр шууд үлдэж, гадагш (offsite) хуулахад амар.

Script нь **3 зүйлийг** хийнэ: DB dump (`pg_dump -F c`), upload volume 2-ыг tar.gz,
`RETENTION_DAYS`-аас (үндсэн **14 хоног**) хуучныг автомат устгах. Үр дүнг `backups/backup.log`-д
бичнэ. Гаралт бүгд `backups/` хавтаст (gitignore-д).

- Windows: [`scripts/backup-db.ps1`](scripts/backup-db.ps1)
- Linux:   [`scripts/backup-db.sh`](scripts/backup-db.sh)

> Хадгалах хугацааг өөрчлөх: script-ийн эхэн дэх `RetentionDays` / `RETENTION_DAYS`-ийг засна.
> Volume нэрийг `docker volume ls`-ээр баталгаажуул — бодит нэр нь **давхар prefix**-тэй
> (`taskflow_taskflow_uploads`, `taskflow_taskflow_public_uploads`). Шалтгааныг
> [Volume нэрийн тэмдэглэл](#volume-нэрийн-тэмдэглэл-давхар-prefix) хэсгээс хар.

### Гараар турших (эхлээд заавал 1 удаа)
```powershell
# Windows
powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1
```
```bash
# Linux
sh scripts/backup-db.sh
```
Дараа нь `backups/` дотор `taskflow_YYYYMMDD_HHMM.dump`, `uploads_*.tar.gz`,
`public_uploads_*.tar.gz` үүссэн, `backup.log`-д "БҮГД АМЖИЛТТАЙ" бичигдсэн эсэхийг шалга.

### Автоматжуулалт — Windows (Task Scheduler)
Өдөр бүр 02:00 цагт ажиллуулах даалгавар нэг мөрөөр үүсгэнэ (Admin PowerShell дээр,
`D:\taskflow`-г бодит замаар соль):
```powershell
$action  = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File D:\taskflow\scripts\backup-db.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 02:00
Register-ScheduledTask -TaskName "TaskFlow-Backup" -Action $action -Trigger $trigger `
  -RunLevel Highest -Description "TaskFlow өдөр тутмын DB + файл backup"
```
Шалгах: Task Scheduler → `TaskFlow-Backup` → **Run** дараад `backups/backup.log`-ийг хар.

> **Бодит байдал (2026-12-03, OPS-006):** энэ task өмнө нь хэзээ ч бүртгэгдээгүй байсан — backup зөвхөн deploy бүрт гараар хийгдэж байв. Одоо `TaskFlow-Backup` бүртгэгдсэн: өдөр бүр 02:00, хэрэглэгчийн session-д (Docker Desktop тэнд ажилладаг тул `-LogonType Interactive -RunLevel Limited`), унтарсан байсан бол асахад нөхөж ажиллана (`-StartWhenAvailable`), 1 цагийн хязгаартай. Task-ийг `Get-ScheduledTask TaskFlow-Backup | Get-ScheduledTaskInfo`-ээр (LastTaskResult 0 = OK, 2 = гадаад хуулбар амжилтгүй) хянана.

### Гадаад хуулбар (OPS-006)
`backup-db.ps1` backup бүрийн дараа тухайн өдрийн 3 файлыг гадаад хавтас руу (`robocopy`, хэмжээг тулгана) хуулж, тэнд локалаас 2 дахин урт (28 хоног) хадгална. Зам: `backups\offsite-path.txt`-ийн эхний мөр (`\\nas\share\taskflow` г.м.; `backups/` git-д ордоггүй) эсвэл `TASKFLOW_BACKUP_OFFSITE` env. Тохируулаагүй бол алгасна; хуулж чадахгүй бол локал backup хэвээр, exit 2 + логт «АНХААРУУЛГА».

### Сэргээх туршилт — сар бүр
`powershell -ExecutionPolicy Bypass -File scripts\restore-test.ps1` — хамгийн сүүлийн dump-ийг ТҮР `postgres:16` container-т (порт нээхгүй) сэргээж, 7 гол хүснэгтийн мөрийн тоог production-тэй тулгана (production-д зөвхөн `count`), upload архивуудыг `tar -tzf`-ээр шалгаад container-ийг устгана. Үр дүн `backups/backup.log`-д `[restore-test]`. 2026-12-03-ны анхны туршилт: 26 с, бүх тоо таарсан.

### Автоматжуулалт — Linux (cron, ирээдүйн сервер)
```bash
chmod +x /opt/taskflow/scripts/backup-db.sh
crontab -e
# Доорх мөрийг нэмнэ (өдөр бүр 02:00):
0 2 * * * /opt/taskflow/scripts/backup-db.sh >> /opt/taskflow/backups/cron.log 2>&1
```

## Сэргээх (restore)

### DB сэргээх
> ⚠️ `pg_restore --clean` нь одоо байгаа өгөгдлийг **дарж бичнэ**. Эхлээд одоогийн
> төлөвийг backup хийж аваад дараа сэргээ.
```bash
# 1. Dump-ыг container руу хуулах
docker cp backups/taskflow_YYYYMMDD_HHMM.dump taskflow-db:/tmp/restore.dump

# 2. Сэргээх (--clean: хуучин объект устгаад дахин үүсгэнэ)
docker exec taskflow-db pg_restore -U taskflow -d taskflow --clean --if-exists /tmp/restore.dump

# 3. Түр файлыг цэвэрлэх
docker exec taskflow-db rm -f /tmp/restore.dump
```
Ноцтой эвдрэлийн үед бүрэн шинээр сэргээх бол: DB-г drop/create хийгээд (`--create` ашиглах
эсвэл `dropdb`/`createdb`) дараа restore хийнэ.

### Файл (volume) сэргээх
```bash
# uploads volume-ыг tar.gz-ээс задлах (одоогийн агуулгыг дарна)
docker run --rm -v taskflow_taskflow_uploads:/data -v "$PWD/backups:/backup" alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/uploads_YYYYMMDD_HHMM.tar.gz -C /data"

# public uploads volume ижилхэн
docker run --rm -v taskflow_taskflow_public_uploads:/data -v "$PWD/backups:/backup" alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/public_uploads_YYYYMMDD_HHMM.tar.gz -C /data"

# Эзэмшлийг засахын тулд app-ыг restart (entrypoint chown хийнэ)
docker compose restart app
```
> Windows PowerShell дээр `$PWD` ажиллана; эсвэл `${PWD}` эсвэл бүтэн замыг бичнэ.

### Restore-ыг ТУРШИХ (батлах)
Backup бодитоор сэргээгддэгийг үе үе шалга:
1. Түр DB үүсгэх: `docker exec taskflow-db createdb -U taskflow taskflow_test`
2. Dump-ыг тэнд restore: `docker exec taskflow-db pg_restore -U taskflow -d taskflow_test /tmp/restore.dump`
3. Хүснэгт/мөр тоолж шалгах:
   `docker exec taskflow-db psql -U taskflow -d taskflow_test -c "\dt"` →
   `... -c "SELECT count(*) FROM users;"`
4. Цэвэрлэх: `docker exec taskflow-db dropdb -U taskflow taskflow_test`

Volume backup-ыг батлах: tar-ын агуулгыг задлалгүй жагсаах —
`docker run --rm -v "$PWD/backups:/backup" alpine tar tzf /backup/uploads_YYYYMMDD_HHMM.tar.gz | head`.

## Volume нэрийн тэмдэглэл (давхар prefix)
Docker Compose нь named volume бүрд **project нэрийг prefix** болгодог. Project нэр нь
анхдагчаар compose файл байрлах **хавтасны нэр** (энд `taskflow`). Volume-уудыг мөн
`taskflow_*` гэж нэрлэсэн тул бодит Docker volume нэр **давхар prefix**-тэй болно:

| compose доторх нэр            | БОДИТ Docker volume нэр                 |
|------------------------------|-----------------------------------------|
| `taskflow_pgdata`            | `taskflow_taskflow_pgdata`              |
| `taskflow_uploads`           | `taskflow_taskflow_uploads`             |
| `taskflow_public_uploads`    | `taskflow_taskflow_public_uploads`      |

`docker-compose.yml`-д `name:`-г яг энэ бодит нэрээр тогтоосон — ингэснээр `up` бүрд
одоо байгаа өгөгдөлтэй volume-той холбогдож, шинэ хоосон volume үүсэхгүй.

> ⚠️ **Шинэ орчинд deploy** (өөр хавтас/сервер нэр) хийвэл project нэр өөр болж, `name:`
> тогтоосон тул volume нэр хэвээр үлдэнэ — гэхдээ эхлэхийн өмнө `docker volume ls`-ээр
> нэрсийг **заавал шалга**. Зөрвөл `docker-compose.yml` + `backup-db.*` дахь нэрсийг
> тааруул.

## Аюулгүй байдлын тэмдэглэл
- `.env.production` нь gitignore-д — **хэзээ ч commit хийхгүй**.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` нь build арг **биш**, runtime-д compose-ийн `environment`-ээр дамжина (OPS-004), тиймээс image давхаргад шингэхгүй. `.env.production`-д байхгүй бол compose эхлэхгүй.
- Контейнер `HEALTHCHECK`-тэй (`/login` 200): `docker ps`-ийн STATUS-д `healthy` харагдана.
- Нэвтрэх оролдлогын хязгаар: IP-г TCP socket-оос авна (proxy нь клиентийн `x-forwarded-for`-ийг хасдаг). Docker Desktop NAT-ийн ард бүх хэрэглэгч нэг IP-тэй харагдаж магадгүй тул sign-in хязгаар 60/мин/IP. Reverse proxy тавибал энэ тохиргоог шинэчилнэ.
- Secret солих (rotation) → бүх session/form эвдэрнэ. Зөвхөн зайлшгүй үед.
- DB порт LAN-д нээлттэй биш (127.0.0.1 only).

## Сайжруулалтын 3-р үе шат — production-д хэрэгжүүлэх (нэг удаа, дарааллыг баримтална)
Эх сурвалж: `docs/improvement/migrations/phase3-rbac.sql`, `phase3-rls.sql`, `docs/improvement/research/RLS_DESIGN.md`.
Доорх SQL-ийг host дээрээс `psql`-ээр (эсвэл `docker exec -it taskflow-db psql -U taskflow -d taskflow`) ажиллуулна.

1. **Backup:** `scripts/backup-db.ps1` (эсвэл `.sh`).
2. **Зөвхөн уншдаг тайлан:** `ALLOW_PROD_READONLY=1 DATABASE_URL=<prod owner url> npx tsx scripts/dry-run/rbac-integrity.ts`. Устгагдах мөрүүдийг харна.
3. **Шинэ кодыг deploy** (`docker compose --env-file .env.production up -d --build`). `DATABASE_URL_APP`-гүйгээр owner-оор ажиллана. Хуучин код хасагдах баганыг уншдаг тул SQL-ээс **өмнө** deploy хийнэ.
4. **RBAC migration:** `phase3-rbac.sql`, дараа нь `DATABASE_URL=<prod owner url> npx tsx scripts/backfill-permissions.ts`.
5. **RLS app role:**
   ```sql
   CREATE ROLE taskflow_app LOGIN NOBYPASSRLS PASSWORD '<шинэ хүчтэй нууц үг>';
   GRANT CONNECT ON DATABASE taskflow TO taskflow_app;
   GRANT USAGE ON SCHEMA public TO taskflow_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO taskflow_app;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO taskflow_app;
   ALTER DEFAULT PRIVILEGES FOR ROLE taskflow IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO taskflow_app;
   ALTER DEFAULT PRIVILEGES FOR ROLE taskflow IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO taskflow_app;
   ```
6. **RLS policy:** `phase3-rls.sql`.
7. **`.env.production`-д** `DATABASE_URL_APP=postgresql://taskflow_app:<нууц үг>@db:5432/taskflow` нэмж `docker compose ... up -d`. Логт `[db] DATABASE_URL_APP is not set` гарахгүй байх ёстой.
8. **Шалгах:** нэвтэрч хэд хэдэн хуудас нээгээд `SELECT usename, count(*) FROM pg_stat_activity WHERE datname='taskflow' GROUP BY 1;` ажиллуулна. Апп `taskflow_app`-аар холбогдсон байх ёстой.
9. **Build cache:** өмнөх image-д `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` build arg байдлаар шингэсэн. `docker image prune` + `docker builder prune` хийнэ. Боломжтой бол түлхүүрийг шинээр үүсгэнэ (солих үед нээлттэй form/session нэг удаа эвдэрнэ).

**Анхаар:** `db:push` нь policy-г хадгална (schema-д зарласан), `FORCE ROW LEVEL SECURITY`-д хүрдэггүй. Шинэ RLS хүснэгт нэмэх бүрт SQL файл болон schema-г хамт шинэчилнэ.

**Буцаах:** `.env.production`-оос `DATABASE_URL_APP`-ийг хасаж restart хийвэл апп owner-оор (RLS-гүй) ажиллана. Бүтцийн rollback нь SQL файл бүрийн төгсгөлд байгаа.

## Сайжруулалтын 4-р үе шат — production-д хэрэгжүүлэх (нэг удаа, дарааллыг баримтална)
Эх сурвалж: `docs/improvement/migrations/phase4-*.sql`, `scripts/dry-run/*`, `docs/improvement/PROGRESS.md` (4.0–4.8). 3-р үе шатны алхмууд (дээрх хэсэг) өмнө нь хэрэгжсэн байх ёстой.
Бүх schema өөрчлөлт нэмэлт (ADD COLUMN IF NOT EXISTS) тул **SQL-ийг шинэ кодыг асаахаас ӨМНӨ** ажиллуулна (шинэ код шинэ баганыг уншина; хуучин код тэдгээрийг үл тооно). Эрхийн sync мөн апп асахаас өмнө — эс бөгөөс шинэ эрх (okr:read, request:manage г.м.) хэнд ч байхгүй тул зарим хуудас түр `/forbidden` болно.
`DATABASE_URL=<prod owner url>` (taskflow_app биш) ашиглана. Скриптүүдийг repo-ийн шинэ checkout-оос `npx tsx`-ээр ажиллуулна.

1. **Backup:** `scripts/backup-db.ps1` (эсвэл `.sh`). Сэргээх журам: дээрх «Сэргээх».
2. **Зөвхөн уншдаг тайлангууд** (`ALLOW_PROD_READONLY=1`; юу ч өөрчлөхгүй) — гаралтыг хадгалж, хянана:
   - `scripts/dry-run/rbac-catalog-sync.ts` — нэмэгдэх эрх, дүр бүрт олгогдох шилжилтийн эрх (okr:read, request:manage, schedule:manage:unit, announcement:manage:unit г.м.);
   - `scripts/dry-run/hr-009-hunii-oron-tur.ts` — хүний оронд түр ажилтны үндсэн нэгж (HR-009); C/D зөрчлийг ХН гараар;
   - `scripts/dry-run/email-normalize.ts` — том үсэгтэй имэйл (AUTH-006); давхардал гарвал SQL-ээс өмнө гараар шийднэ;
   - `scripts/dry-run/leave-entitlement-4.4.ts`, `scripts/dry-run/holidays-4.4.ts` — амралтын эрх, баярын жагсаалт (24 тогтмол баяр, нэр засвар, ХН шалгах билгийн тооллын мөрүүд);
   - `scripts/dry-run/meeting-scores-4.5.ts` — хурлын дундаж оноо;
   - `scripts/dry-run/kpi-4.6.ts`, `review360-4.6.ts`, `badges-4.6.ts` — KPI нийт оноо, 360 нуугдах үр дүн, 0 босготой цол (буцаах эсэхийг Тохиргоо → «Цол буцаах»-аар шийднэ);
   - `scripts/dry-run/quiz-games-4.7.ts` — **3-р хэсэг:** «Бүгд» аудиторитой заавал тест динамик болоход хугацаа нь өнгөрсөн шинэ ажилтнууд deploy-ийн даруйд хаагдана → тоог урьдчилан ажилтнуудад мэдэгдэнэ;
   - `scripts/dry-run/communication-4.8.ts` — давхар авто пост (устгахгүй), давхар нэртэй файл, эзэнгүй файл, урт зарлал/чат.
   - Мөн: `select max(length(body)) from letters; select max(length(body)) from letter_replies;` (Q-34: 20 000-аас урт бол хэрэглэгчид мэдэгдэнэ — хуучин бичлэг уншигдана, шинэ бичилт л хязгаарлагдана).
   - Ажлаас гарах sweep (4.2, `src/server/jobs/departures.ts`-тэй ижил нөхцөл) — эдгээр хэрэглэгч deploy-ийн дараах эхний хүсэлтээр идэвхгүй болж session нь устна:
     ```sql
     select count(*) from users u join employee_profiles p on p.user_id = u.id
     where u.is_active and p.profile_status = 'archive'
       and not exists (select 1 from employee_appointments a where a.employee_id = p.id and a.is_current)
       and (select max(h.end_date) from employment_history h where h.employee_id = p.id and h.termination_type is not null) < current_date;
     ```
3. **Schema/өгөгдлийн SQL** (дарааллаар, тус бүр нэг транзакц, idempotent):
   `phase4-auth.sql` → `phase4-hr.sql` → `phase4-leave-schedule.sql` → `phase4-meetings.sql` → `phase4-evaluation.sql` → `phase4-quiz.sql` → `phase4-communication.sql`.
   (`phase4-hr.sql` 2026-11-17-нд хэрэгжсэн — `PRODUCTION_CHECKLIST.md` D3b; idempotent тул давтахад `INSERT 0 0`.)
4. **Эрхийн sync:** `npx tsx scripts/backfill-permissions.ts` (2-р алхмын `rbac-catalog-sync` тайлантай тулгана).
5. **Шинэ кодыг deploy:** `docker compose --env-file .env.production up -d --build`.
6. **Шалгах:**
   - нэвтрэх (5 буруу оролдлого → 15 мин түгжээ, админ «Түгжээ тайлах»);
   - зарлал (нэгжийн удирдлагаар «Шинэ зарлал» — «Бүх ажилтан» сонголтгүй), чат mention мэдэгдэл;
   - тест өгөх (дуусгах, үр дүн), live тэмцээн (restart-ийн дараа ч үргэлжилнэ — `[live-quiz-tick] starting` лог);
   - ээлжийн амралтын хуанли (баяр DB-ээс), сарын хуваарь батлах;
   - логт `[compliance-gate]`, `[db]` алдаа гараагүй байх.
7. **ХН-ийн гар ажил:** билгийн тооллын баяруудыг (Цагаан сар г.м.) жил бүр «Баярын өдрүүд»-д оруулна (кодод таамаглахгүй, 4.4b).

**Буцаах:** schema өөрчлөлтүүд нэмэлт тул хуучин image-ийг асаахад ажиллана (шинэ багана үл тоогдоно). Бүтцийн rollback SQL файл бүрийн төгсгөлд. Өгөгдлийн засварууд (имэйл нормчлол, баяр, хаагдсан тоглоомын гацсан оролдлого, судалгаа хаах) бизнес дүрмийн засвар тул буцаахгүй — шаардлагатай бол backup-аас.

## Сайжруулалтын 5-р үе шат — production-д гаргах (dark/light, UI)
Schema, өгөгдөл, эрхийн өөрчлөлт **байхгүй** — зөвхөн код. Dry-run, SQL, эрхийн sync шаардлагагүй.
Командууд **Git Bash**-д (`cd /d/taskflow`). Git Bash нь `/tmp/...` мэт container доторх замыг Windows зам болгож эвддэг —
ийм зам дамжуулах `docker exec/cp/run` командын өмнө `MSYS_NO_PATHCONV=1` тавина (доорх алхмуудад шаардлагагүй).

1. **Backup** — Windows-д туршигдсан PowerShell скриптийг Git Bash-аас дуудна (`backup-db.sh` нь Linux хостод; Git Bash-д
   `MSYS_NO_PATHCONV=1`-гүй бол container зам эвдэрнэ):
   ```bash
   powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1
   tail -3 backups/backup.log        # «БҮГД АМЖИЛТТАЙ»
   ```
2. **Буцаах image-ийг хадгалах:**
   ```bash
   docker images taskflow-app        # latest байгааг шалгах
   docker tag taskflow-app:latest taskflow-app:pre-phase5
   ```
3. **Код** — production ба dev нэг хавтас тул build-ийн өмнө заавал `master`:
   ```bash
   git switch master && git pull --ff-only && git log --oneline -1   # a07b072 (эсвэл шинэ merge)
   ```
4. **Build + асаах** (`NEXT_PUBLIC_APP_URL` build үед `.env.production`-оос шингэнэ — `npm run build`-ийг шууд бүү ажиллуул):
   ```bash
   docker compose --env-file .env.production up -d --build
   docker compose ps                 # taskflow-app: Up (healthy)
   docker compose logs --tail 100 app
   ```
5. **Шалгах** (хөтчөөр):
   - тохиргоо «Цайвар» + OS бараан, мөн эсрэгээр — badge/icon сонгосон горимоо дагаж байгаа;
   - brand өнгөтэй байгууллагаар товч, идэвхтэй цэс, холбоос хоёр горимд уншигдаж байгаа;
   - HR дашбоард, үнэлгээ/хурлын тайлангийн графикууд (dark-д анивчихгүй);
   - ажилтны жагсаалтад чөлөөтэй ажилтны «төрөл · огноо хүртэл» шошго.
6. **Буцаах (шаардлагатай бол)** — DB өөрчлөгдөөгүй тул өөр алхамгүй:
   ```bash
   docker tag taskflow-app:pre-phase5 taskflow-app:latest
   docker compose --env-file .env.production up -d      # --build-гүй
   ```
7. **1–2 өдрийн дараа:**
   ```bash
   docker image rm taskflow-app:pre-phase5 taskflow-app:pre-phase34
   docker builder prune
   ```
8. Deploy-ийн дараа dev ажлаа үргэлжлүүлэхдээ: `git switch improve/phase-6-navigation`.

## Сайжруулалтын 7-р үе шат — production-д гаргах (хувилбар шинэчлэл)
Schema, өгөгдөл, эрхийн өөрчлөлт **байхгүй** — зөвхөн хамаарлын хувилбар + код (`xlsx` → `exceljs` уншигч). Dry-run, SQL,
эрхийн sync шаардлагагүй. Image нь `npm ci`-аар шинэ `package-lock.json`-оос бүтнэ. Node `node:22-alpine` хэвээр
(`engines`: `^22.22.2 || >=24.15.0`; deploy-ийн өмнөх production runtime v22.23.5).

1. **Backup** ба **буцаах image** — 5-р үе шатны 1–2-р алхамтай ижил (`taskflow-app:pre-phase7` гэж tag).
2. **Код:** `git switch master && git pull --ff-only`.
3. **Build + асаах:** `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` → `docker compose ps` (healthy), `docker compose logs --tail 100 app`.
   `--pull` нь кэшэд үлдсэн хуучин `node:22-alpine`-ийг шинэчилнэ — build дотор `node -v` ≥ 22.22.2 байх ёстой (`npm ci` `engines` анхааруулга гаргавал зогсоож шалга).
4. **Шалгах** (хөтчөөр):
   - нэвтрэх/гарах (better-auth 1.7.28);
   - тестийн сан → «Excel импорт»: загварыг татаж бөглөөд урьдчилан харах → импортлох; хуучин `.xls` → «Хуучин .xls формат дэмжигдэхгүй» мэдээлэл;
   - файлын хадгалагчид `.xlsx` урьдчилан харах;
   - зарлал/мэдээний editor (tiptap 3.35) — текст, зураг, өнгө, тэгшлэлт; хадгалсан HTML зөв харагдана.
5. **Буцаах:** `docker tag taskflow-app:pre-phase7 taskflow-app:latest && docker compose --env-file .env.production up -d`.
6. **1–2 өдрийн дараа:** `docker image rm taskflow-app:pre-phase7 && docker builder prune`.

## Сайжруулалтын 8-р үе шат — production-д гаргах
### 8a (гүйцэтгэл, цэгцлэл)
1. Backup + `taskflow-app:pre-phase8` tag (5-р үе шатны 1–2-р алхам).
2. **Index (8.1)** — апп ажиллаж байхад, транзакцгүй (`CONCURRENTLY` — хүснэгт түгжихгүй):
   ```bash
   docker cp docs/improvement/migrations/phase8-indexes.sql taskflow-db:/tmp/
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/phase8-indexes.sql'
   ```
   Давтан ажиллуулж болно (`IF NOT EXISTS`). Алдаа гарвал хагас үүссэн `INVALID` index-ийг `DROP INDEX CONCURRENTLY` хийгээд дахин ажиллуул.
   ⚠ `db:push`-ийг production-д ажиллуулах бол эхлээд diff-ийг хар: dev дээр push нь **баталгаажуулалтгүй** гүйцэтгэдэг бөгөөд өмнөх зөрүү (2 FK constraint-ийн нэр: `meeting_assignment_targets`, `monthly_schedules`) байна — index-үүд diff-д гарах ёсгүй.
2b. **Бүрэн бүтэн байдал (8.7d)** — эхлээд dry-run, дараа нь SQL:
   ```bash
   ALLOW_PROD_READONLY=1 DATABASE_URL=<prod owner url> npx tsx scripts/dry-run/integrity-8.7.ts
   ```
   1-р хэсэг (төлөвийн буруу утга) ба 2-р хэсэг (давхардсан хуваарь) **0** байх ёстой — 0 биш бол зогсоож шийдвэр гарга. Дараа нь:
   ```bash
   docker cp docs/improvement/migrations/phase8-integrity.sql taskflow-db:/tmp/
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/phase8-integrity.sql'
   ```
   (18 төлөвийн CHECK, FK нэр 3, даалгаврын хэрэглэгчийн FK → RESTRICT, `uq_monthly_schedule_org_wide`.)
   Үүний дараа `db:push` нь index/constraint-ийн хувьд «өөрчлөлтгүй» байх ёстой (CI ижил шалгалт хийдэг).
3. Build + асаах: `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d`.
4. Шалгах: мэдэгдлийн хонх/`/notifications` хуудаслалт, чатын жагсаалт (сүүлийн мессеж), захидал «цааш үзэх», sidebar навигаци.

### 8b (RLS 2-р шат, auth баганын эрх, uploads)
⚠ Дараалал чухал: `uploads` хүснэгт image-ээс **өмнө** (шинэ код upload бүрийг бүртгэнэ), RLS ба grant image-ийн **дараа** (хуучин код ХН-ийн хүснэгтэд org контекстгүй хандана, Better-Auth нь app role-оор нууц үг уншина).
1. Backup + `taskflow-app:pre-phase8b` tag.
2. **uploads хүснэгт (8b.4)** — хуучин апп ажиллаж байхад (хуучин код энэ хүснэгтийг ашигладаггүй):
   ```bash
   docker cp docs/improvement/migrations/phase8b-uploads.sql taskflow-db:/tmp/
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/phase8b-uploads.sql'
   ```
   ⚠ `db:push` хүснэгтийг өөрөө үүсгэвэл policy нь USING/WITH CHECK-гүй (бүх мөрийг зөвшөөрдөг) болно — энэ SQL-ийг заавал ажиллуул (policy-г дахин үүсгэж FORCE тавина).
3. Build + асаах (8b image): `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d`.
4. **RLS 2-р шат + auth эрх (8b.2/8b.3)** — шинэ image асаасны дараа шууд:
   ```bash
   for f in phase8b-rls.sql phase8b-auth-grants.sql; do docker cp docs/improvement/migrations/$f taskflow-db:/tmp/; done
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/phase8b-rls.sql -f /tmp/phase8b-auth-grants.sql'
   ```
   `.env.production`-д `DATABASE_URL_APP` (taskflow_app) байх ёстой — үгүй бол апп owner-оор ажиллаж RLS хэрэгжихгүй (лог: `[db] DATABASE_URL_APP is not set`).
5. Шалгах (smoke): нэвтрэх/гарах, нууц үг солих (бусад session цуцлагдана), ХН-ийн ажилтны 7 tab + засвар, амралт хүсэх/батлах, бүртгэлийн хүсэлт, ХН самбар, сарын хуваарь батлах, чат/feed/зарлалд файл хавсаргах ба илгээхээс өмнө устгах, файлын санд хуулах.
   DB-д: `SELECT has_column_privilege('taskflow_app','accounts','password','SELECT');` → `f`; `SELECT relforcerowsecurity FROM pg_class WHERE relname IN ('employee_profiles','uploads');` → `t`.
6. **Backfill (D-46)** — эхлээд dry-run (зөвхөн уншина), тайланг хянаад:
   ```bash
   ALLOW_PROD_READONLY=1 DATABASE_URL=<prod owner url> npx tsx scripts/backfill-uploads.ts
   ALLOW_PROD_WRITE=1   DATABASE_URL=<prod owner url> npx tsx scripts/backfill-uploads.ts --apply
   ```
   (`private/uploads` нь volume-д байгаа тул скриптийг тухайн замыг харах орчинд ажиллуул.) Бүртгэлгүй файлыг зөвхөн админд харуулах хязгаарлалт — тайлангийн дараа тусдаа шийдвэр.
**Буцаах:** эхлээд `phase8b-auth-grants.sql` ба `phase8b-rls.sql`-ийн «Rollback» блок, дараа нь `taskflow-app:pre-phase8b` image. `uploads` хүснэгтийг үлдээж болно (хуучин код ашигладаггүй).

## Сайжруулалтын 9-р үе шат — production-д гаргах
### 9a (strict CSP Report-Only, хүртээмж)
Schema / SQL өөрчлөлтгүй — зөвхөн код. `.env.production`-д шинэ заавал хувьсагч байхгүй (`CSP_MODE` анхдагч нь Report-Only).
1. Backup + `docker tag taskflow-app:latest taskflow-app:pre-phase9a`.
2. `git switch master && git pull --ff-only`; build + асаах: `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d`.
3. Шалгах: `curl -sI http://localhost:3000/login | grep -i content-security-policy-report-only` — `nonce-…` ба `strict-dynamic` агуулна; хуудсууд нээгдэнэ, бараан/цайвар горим анивчихгүй (next-themes nonce).
4. **Ажиглалт (1 долоо хоног):** `docker compose --env-file .env.production logs --since 168h app | grep csp.violation` — `directive`/`blocked`/`page`-ээр бүлэглэн хянах. Хэвийн бус зүйл гарвал (жишээ нь browser extension-ийн `blocked` origin) Claude-д үзүүл.
5. **Мөрдөх:** зөрчил 0 (эсвэл зөвхөн extension) бол `.env.production`-д `CSP_MODE=enforce` нэмээд `docker compose --env-file .env.production up -d` (build хэрэггүй — env runtime-д уншигдана). Буцаах: мөрийг хасаад дахин `up -d`.

### 9b (modal, хуудасны төлөв, form, responsive, хэрэглэгчийн санал)
Schema / SQL / env өөрчлөлтгүй — зөвхөн код (албан тушаалын хүний тоо нь байгаа хүснэгтээс уншдаг query).
1. Backup + `docker tag taskflow-app:latest taskflow-app:pre-phase9b`.
2. `git switch master && git pull --ff-only`; `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d`.
3. Smoke: буруу хаяг (`/no-such-page`) → «Хуудас олдсонгүй»; хурал/хүсэлтийн modal Escape-ээр хаагдана; /positions — «Төрөл», «Хүний тоо» багана; мэдэгдлийн цэг дээр хулгана барихад уншсан болно; гар утсаар /tasks, /units хажуу тийш гүйлгэгдэхгүй.
4. Буцаах: `docker tag taskflow-app:pre-phase9b taskflow-app:latest && docker compose --env-file .env.production up -d`.


## Сарын хуваарийн цагийн сонголт (U-18 / U-19) — production-д гаргах
**Schema нэмэлт:** шинэ хүснэгт `position_allowed_shift_types` (байгаа өгөгдөл хөндөгдөхгүй). Image-ээс **өмнө** SQL-ээ ажиллуулна — эсрэг дарааллаар бол шинэ код хүснэгт олдохгүй гэж алдаа өгнө.
1. Backup + `docker tag taskflow-app:latest taskflow-app:pre-u18`.
2. SQL (давтан ажиллуулж болно — `IF NOT EXISTS`):
   ```bash
   docker cp docs/improvement/migrations/schedule-allowed-shifts.sql taskflow-db:/tmp/
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/schedule-allowed-shifts.sql'
   ```
   Апп-ын role-д эрх: owner-ийн `ALTER DEFAULT PRIVILEGES` (rls-setup) шинэ хүснэгтэд автоматаар SELECT/INSERT/UPDATE/DELETE өгнө — шалгах: `\dp position_allowed_shift_types`-д `taskflow_app=arwd`.
3. `git switch master && git pull --ff-only`; `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d`.
4. Smoke: Цагийн хуваарь → «Албан тушаалын тохиргоо» — «Нэмэлт цагууд» багана, сонгох цонх; «Сарын хуваарь» нүд — цагийн уртаар бүлэглэсэн, эхлэх–дуусах цагтай, «Бусад цаг…»; 1-ний өдөр ажиллах хүмүүс жагсаалтын дээр.
5. Буцаах: `docker tag taskflow-app:pre-u18 taskflow-app:latest && docker compose --env-file .env.production up -d` (хүснэгт үлдэж болно — хуучин код уншдаггүй; бүр устгах бол `DROP TABLE position_allowed_shift_types;`).

## RLS 3-р шат (RM-07 / D-52)
### Step 0 — org-ийн холболтын pool (кодын өөрчлөлт, SQL-гүй)
`db` нь хүсэлтийн байгууллагын pool руу чиглэнэ (`app.org_id` холболтын startup параметр, `src/db/org-routing.ts`); super-admin — owner pool. Шинэ RLS асаагаагүй тул зан төлөв өөрчлөгдөхгүй.
1. Backup + `docker tag taskflow-app:latest taskflow-app:pre-rm07-0`.
2. `git switch master && git pull --ff-only`; build + `up -d`.
3. Smoke: нэвтрэх, dashboard, ХН, хуваарь; super-admin-аар байгууллагууд / бүтэц (`?org=`).
4. Холболт: `select usename, count(*) from pg_stat_activity group by 1` — `taskflow_app` org тутам ≤5 (`DB_ORG_POOL_MAX`).
5. **Яаралтай унтраах:** `.env.production`-д `DB_ORG_ROUTING=0` → `docker compose --env-file .env.production up -d` (build-гүй). Буцаах image: `pre-rm07-0`.
### Batch 1 — 16 гол хүснэгтэд RLS (SQL)
Алхам алхмаар журам, шалгуур, гүйцэтгэлийн тэмдэглэл: **`docs/improvement/PRODUCTION_ROLLOUT_rm07-batch1.md`**.
**Production-д хэрэгжсэн: 2026-12-09** (гүйцэтгэлийн тэмдэглэл — дээрх файлд).
Урьдчилсан нөхцөл: Step 0-ийн image production-д (routing асаалттай, `DB_ORG_ROUTING=0` **биш**). Image шинэчлэх шаардлагагүй — зөвхөн SQL (`docs/improvement/migrations/rm07-batch1-rls.sql`; бүтэц, даалгавар, хурал, хуваарь, зарлал, баярын өдөр).
1. Урьдчилсан шалгалт (зөвхөн уншина): `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql` — `null_org` бүгд 0, app role-ийн эрх бүгд `t`.
2. Backup.
3. SQL:
   ```bash
   MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch1-rls.sql
   ```
4. 1-ийн командыг дахин: бүгд `t / t / org_isolation`, `mismatches` 0, org-гүй үед 0 мөр. Лог: `row-level security` / `42501` алга.
5. Smoke (энгийн хэрэглэгч + super-admin): /units, /positions, /tasks, /meetings, /work-schedule, /announcements, /leave (баярын өдөр). Хоосон жагсаалт гарвал → 6.
6. **Буцаах (секундэд, build-гүй):** `docs/improvement/migrations/rm07-batch1-rls-rollback.sql`-ийг 3-ын командаар ажиллуулна. ⚠ Batch 1-ийн дараа `DB_ORG_ROUTING=0` нь буцаалт **биш** — routing унтарвал эдгээр хүснэгт хоосон харагдана; эхлээд rollback SQL.
### Batch 2 — 61 engagement хүснэгтэд RLS (image + SQL)
**Production-д хэрэгжсэн: 2026-12-09** (гүйцэтгэлийн тэмдэглэл — runbook-д).
Алхам алхмаар журам, шалгуур, гүйцэтгэлийн тэмдэглэл: **`docs/improvement/PRODUCTION_ROLLOUT_rm07-batch2.md`**.
Тест / live тэмцээн, crossword, wordsearch, судалгаа, OKR, KPI, гүйцэтгэлийн үнэлгээ, 360°, цол, feed, файлын сан.
**Дараалал: эхлээд image, дараа нь SQL.** Хүсэлтийн гаднах код (live quiz tick, wordsearch broadcast, `after()`-ийн цолын ажил, instrumentation) эдгээр хүснэгтэд хүрдэг — шинэ image тэдгээрийг `asOrg` / `dbSystem`-ээр хамгаална. Хуучин image + RLS = live тэмцээн гацна.
1. Batch 1-ийн 24 цагийн лог цэвэр; идэвхтэй live тэмцээн байхгүй; `prod-status-check-rm07.sql` — batch 2-ын `null_org` бүгд 0.
2. Backup + `docker tag taskflow-app:latest taskflow-app:pre-rm07-2`; build + `up -d`; smoke.
3. Backup; SQL `docs/improvement/migrations/rm07-batch2-rls.sql` (Batch 1-ийн 3-р алхмын командаар); шалгалт — mismatches 0, org-гүй үед 0.
4. Smoke (ялангуяа live тэмцээний асуулт цагаараа шилжих, wordsearch leaderboard). Буцаах — runbook-ийн төгсгөлд (SQL: `rm07-batch2-rls-rollback.sql`).
### Batch 3a — 20 хүснэгтэд RLS (зөвхөн SQL)
**Production-д хэрэгжсэн: 2026-12-09** (гүйцэтгэлийн тэмдэглэл — runbook-д).
Алхам алхмаар журам, шалгуур, гүйцэтгэлийн тэмдэглэл: **`docs/improvement/PRODUCTION_ROLLOUT_rm07-batch3a.md`**.
Чат, албан бичгийн хавсралт/хариу, хүсэлт, өдрийн мэдээлэл, үнэт зүйлс, амралтын дүрэм + хүүхэд хүснэгт (`conversation_members`, зарлалын хүрээ/уншсан/reaction, `task_actions`, `user_org_units`) — эцэг мөрөөр.
Image шинэчлэхгүй (runtime код өөрчлөгдөөгүй).
1. `prod-status-check-rm07.sql` — batch 3a-ийн `null_org` 0, 1b (`user_org_units`-ийн org зөрүү) 0.
2. Backup; SQL `docs/improvement/migrations/rm07-batch3a-rls.sql` (Batch 1-ийн 3-р алхмын командаар); шалгалт — mismatches 0, org-гүй үед 0.
3. Smoke — ялангуяа ажилтны нэгж/албан тушаал (`user_org_units`), чат, бичиг, хүсэлт. Буцаах — runbook-д (`rm07-batch3a-rls-rollback.sql`).
### Batch 3b — identity хүснэгтүүдэд RLS (image + SQL)
**Production-д хэрэгжсэн: 2026-12-09** (гүйцэтгэлийн тэмдэглэл — runbook-д). RM-07-ийн бүх batch идэвхтэй.
Алхам алхмаар журам, шалгуур, гүйцэтгэлийн тэмдэглэл: **`docs/improvement/PRODUCTION_ROLLOUT_rm07-batch3b.md`**.
`users`, `organizations`, `sessions`, `accounts`, `role_permissions` (+ 3a-гийн 4 хүүхэд хүснэгтэд хэрэглэгчийн org-ийн бичих шалгалт).
**Дараалал: эхлээд image, дараа нь SQL.** Нэвтрэх хүсэлтэд session байхгүй — шинэ image sign-in hook-уудыг `dbSystem`-ээр ажиллуулна. Хуучин image + RLS = идэвхгүй хэрэглэгчийн шалгалт ба lockout алгасагдана.
1. `prod-status-check-rm07.sql` — batch 3b-ийн `null_org` 0 (`role_permissions`-аас бусад), 1b ба 1c 0.
2. Backup + `docker tag taskflow-app:latest taskflow-app:pre-rm07-3b`; build + `up -d`; нэвтрэх smoke.
3. Backup; SQL `docs/improvement/migrations/rm07-batch3b-rls.sql`; шалгалт — mismatches 0, org-гүй үед `app_n = expected`.
4. Smoke — нэвтрэлт (идэвхгүй хэрэглэгч, буруу нууц үг, `last_login_at`), хэрэглэгч үүсгэх / нууц үг reset, role-ийн эрх, байгууллагын тохиргоо. Буцаах — runbook-д (`rm07-batch3b-rls-rollback.sql`).

## RM-17 — даалгаврын жагсаалтын сервер pagination (image + индекс SQL)
**Production-д хэрэгжсэн: 2026-12-10** — backup `taskflow_20261210_0820.dump`, `pre-rm17` = `7c73e6c2`; индекс 2 үүсч `tasks_assigned_by_idx` устсан; health ok, лог 0, `/tasks` smoke OK.
Кодын өөрчлөлт + 2 индекс. Индексийн SQL нь image-ээс өмнө ч хойно ч болно (хуучин image аль ч индекс дээр ажиллана), транзакцгүй (`CONCURRENTLY`).
1. Backup + `docker tag taskflow-app:latest taskflow-app:pre-rm17`.
2. Индекс:
   ```bash
   docker cp docs/improvement/migrations/rm17-task-indexes.sql taskflow-db:/tmp/
   MSYS_NO_PATHCONV=1 docker exec taskflow-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/rm17-task-indexes.sql'
   ```
3. Build + `up -d`; smoke — `/tasks` 3 таб (дотоод таб, хайлт, зэрэг, «Зөвхөн хэтэрсэн», хуудас солих), «Нэгжийн» → «Статистик» (хугацааны шүүлт).
4. Буцаах: `pre-rm17` image; индексийг буцаах шаардлагагүй (rollback мөрүүд SQL файлын толгойд).
