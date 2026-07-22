#!/bin/sh
# TaskFlow — container entrypoint.
# Volume mount эсвэл `docker cp` хийсний дараа upload дэд хавтас/файлууд ROOT
# эзэмшилтэй үлддэг тул nextjs (uid 1001) хэрэглэгч бичиж чадахгүй ("Permission denied").
# Container эхлэх БҮРД эзэмшлийг nextjs руу автомат засаад, дараа эрхээ бууруулж
# (su-exec) процессыг ажиллуулна. Тиймээс restart хийхэд л эзэмшил дахин зөв болно.
set -e

for dir in /app/public/uploads /app/private/uploads; do
  if [ -d "$dir" ]; then
    chown -R nextjs:nodejs "$dir" 2>/dev/null || \
      echo "entrypoint: warning — chown $dir амжилтгүй (эзэмшил өөрчлөгдсөнгүй)" >&2
  fi
done

# Root эрхээ хаяж nextjs хэрэглэгчээр CMD-г ажиллуулна.
exec su-exec nextjs:nodejs "$@"
