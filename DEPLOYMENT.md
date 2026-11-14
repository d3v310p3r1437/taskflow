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
