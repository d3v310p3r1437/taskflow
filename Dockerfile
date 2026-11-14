# TaskFlow — production Docker image (Next.js standalone, multi-stage)
# Build:  docker compose --env-file .env.production up -d --build

FROM node:22-alpine AS base
# sharp / Next.js runtime-д шаардлагатай
RUN apk add --no-cache libc6-compat

# --- 1. Хамаарал суулгах (кэш давхарга) ---
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# --- 2. Build ---
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* нь build үед client bundle-д baked болдог тул ARG-аар дамжина (нууц биш).
# OPS-004: NEXT_SERVER_ACTIONS_ENCRYPTION_KEY-г build-д ӨГӨХГҮЙ — өгвөл image давхарга болон
# .next/server/server-reference-manifest.json-д шингэнэ. Runtime-д .env.production (env_file)-аас
# уншигдана: Next нь process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY-г manifest-ийн түлхүүрээс түрүүлж
# ашигладаг (next/dist/server/app-render/encryption-utils.js) тул rebuild бүрд түлхүүр тогтмол хэвээр.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# --- 3. Runtime (зөвхөн standalone гаралт) ---
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Цагийн бүс — Улаанбаатар (Asia/Ulaanbaatar, UTC+8). Node процесс огноог (new Date(...),
# scheduled эхлэлт, лог) энэ бүсээр тайлбарлана. Alpine-д ENV TZ ГАНЦААРАА хангалтгүй —
# tzdata + /etc/localtime симлинк ЗААВАЛ, эс бол date/localtime UTC хэвээр үлдэнэ.
ENV TZ=Asia/Ulaanbaatar
RUN apk add --no-cache tzdata \
 && cp /usr/share/zoneinfo/Asia/Ulaanbaatar /etc/localtime \
 && echo "Asia/Ulaanbaatar" > /etc/timezone

# su-exec — entrypoint root-оор эзэмшил зассаны дараа nextjs руу эрх бууруулахад.
RUN apk add --no-cache su-exec

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# public (avatars/logos-ийн uploads нь .dockerignore-оор хасагдсан — volume-оор ирнэ)
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Upload хавтсууд — volume эдгээр дээр mount хийгдэнэ (эзэмшигч nextjs байх ёстой)
RUN mkdir -p /app/public/uploads /app/private/uploads \
 && chown -R nextjs:nodejs /app/public/uploads /app/private/uploads

# Entrypoint: container эхлэх бүрд upload хавтсын эзэмшлийг nextjs руу зассаны дараа
# root эрхээ хаяж процессыг ажиллуулна (docker cp/volume-ийн root эзэмшлийг засна).
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# OPS-004: Node процесс ҮРГЭЛЖ nextjs (uid 1001, non-root)-ээр ажиллана. USER nextjs ТАВИХГҮЙ —
# entrypoint root-оор эхэлж зөвхөн upload volume-ийн эзэмшлийг засаад su-exec-ээр эрхээ хаядаг.
EXPOSE 3000

# OPS-004: /login (нийтийн, нэвтрэлтгүй) 200 буцааж байвал healthy. node fetch — нэмэлт багцгүй.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login',{redirect:'manual'}).then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]


