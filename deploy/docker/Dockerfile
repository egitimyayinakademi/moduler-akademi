# syntax=docker/dockerfile:1
# Akademi üretim imajları (hedefler: web, api). Derleme bağlamı depo kökü:
#   docker build -f deploy/docker/Dockerfile --target api .
# Henüz hiçbir yerde derlenmedi (geliştirme makinesinde Docker yok); ilk derlemede doğrulanır.

FROM node:24-alpine AS bagimlilik
# pnpm sürümü package.json "packageManager" alanından gelir (corepack).
RUN corepack enable
WORKDIR /uygulama
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# --- Web: derleme + Caddy ile sunum ---
FROM bagimlilik AS web-derleme
RUN pnpm install --frozen-lockfile --filter "@akademi/web..."
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @akademi/web build

FROM caddy:2-alpine AS web
COPY deploy/docker/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=web-derleme /uygulama/apps/web/dist /srv
EXPOSE 80

# --- API: tsx ile çalışır (derleme adımı yok); migrasyon aracı aynı imajda ---
# Yalnız çalışma zamanı bağımlılıkları: test ve derleme araçları (vitest, vite, typescript) sunucuya gitmez. Kök paket migrate/kuyruk betikleri içindir.
FROM bagimlilik AS api
RUN pnpm install --frozen-lockfile --prod --filter akademi --filter "@akademi/api..."
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY scripts/migrate.mjs scripts/kuyruk-kur.mjs scripts/
COPY db/migrations db/migrations
ENV NODE_ENV=production
# Dekont dizini (DEKONT_DIZIN): adlandırılmış birim ilk bağlanışta bu sahipliği devralır; web kökünün dışında.
RUN mkdir -p /veri/dekont && chown node:node /veri/dekont && chmod 700 /veri/dekont
USER node
WORKDIR /uygulama/apps/api
EXPOSE 3001
CMD ["./node_modules/.bin/tsx", "src/server.ts"]
