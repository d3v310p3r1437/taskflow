# Production rollout: утасны мэдэгдэл (PWA 3-р үе)

Дараалал: **SQL → image**. Эрхийн алхам байхгүй. Түлхүүр (VAPID) тавих хүртэл боломж идэвхгүй, хаана ч харагдахгүй.
Утсанд бодитоор ажиллахад HTTPS хэрэгтэй. Сервер `fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` руу 443 портоор гарах интернэттэй байна.

## Үе 1. Урьдчилсан шалгалт, backup
- Алдааны лог 0, явагдаж буй live тэмцээн байхгүй, C: дискний зай.
- `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` → `БҮГД АМЖИЛТТАЙ`

## Үе 2. SQL
```bash
MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/pwa-push.sql
```
Шалгах → `2`
```bash
docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*) from pg_class where relname in ('push_subscriptions','push_preferences') and relrowsecurity and relforcerowsecurity"
```

## Үе 3. Image
Ердийн журмаар: `docker tag … pre-pwa-push` → build → up → health → лог 0.

## Үе 4. Идэвхжүүлэх (HTTPS бэлэн болсны дараа)
Түлхүүрийг **нэг л удаа** үүсгэнэ: солиход бүх хүн мэдэгдлээ дахин асаана. Дэлгэцэд гаргахгүй, шууд файлд бичнэ.
```bash
npx web-push generate-vapid-keys --json | node -e 'const k=JSON.parse(require("fs").readFileSync(0,"utf8"));require("fs").appendFileSync(".env.production",`\nVAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nVAPID_SUBJECT=https://ЭНД-СИСТЕМИЙН-ХАЯГ\n`)'
```
`VAPID_SUBJECT`-ийг системийн https хаягаар солиод `docker compose --env-file .env.production up -d` (rebuild хэрэггүй). `.env.production`-ийг нууц газар нөөцөлнө.

Smoke: утсанд суулгасан апп → Мэдэгдлүүд → «Утасны мэдэгдэл» → асаах → «Туршиж үзэх» → түгжээтэй дэлгэцэд гарчиг гарна → дарахад систем нээгдэнэ. iPhone, Android тус бүр дээр.

## Буцаах
Түр унтраах: `.env.production`-ийн гурван `VAPID_…` мөрийг хасаад `up -d`. Бүрэн буцаах: өмнөх image; хүснэгтүүд үлдэхэд аюулгүй.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо | Үр дүн |
|---|---|---|
| SQL | 2026-12-26 | Хэрэглэгч «Амжилттай» гэж мэдэгдсэн (гаралт илгээгээгүй) |
| Image | 2026-12-26 | Хэрэглэгч «Амжилттай»; уншиж шалгахад healthy, `badge-96.png` 200. Буцаах хувилбар `pre-pwa-push` |
| Түлхүүр, идэвхжүүлэлт | | HTTPS хүлээж байна |
| Smoke (жинхэнэ утас) | | |
