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

## Backup (санал)
- DB:      `docker exec taskflow-db pg_dump -U taskflow taskflow > backup.dump`
- Файлууд: `taskflow_uploads`, `taskflow_public_uploads` volume-уудыг тогтмол архивлах.

## Аюулгүй байдлын тэмдэглэл
- `.env.production` нь gitignore-д — **хэзээ ч commit хийхгүй**.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` build арг тул image давхаргад шингэнэ. Дотоод
  ганц instance-д зөвшөөрөгдөнө; image-ийг гадагш түгээхгүй.
- Secret солих (rotation) → бүх session/form эвдэрнэ. Зөвхөн зайлшгүй үед.
- DB порт LAN-д нээлттэй биш (127.0.0.1 only).
