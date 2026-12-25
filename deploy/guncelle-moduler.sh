#!/usr/bin/env bash
# Akademi: 8908a85 -> 6844a52 (güvenlik düzeltmeleri ve modüler yapı, kararlar/23; migrasyon ve ortam değişkeni YOK). Sunucuda root olarak sırayla: kontrol, yedek, derle, uygula, dogrula. geri: eski imajlar.
# Gizli değer basmaz. Arşiv: git archive 6844a52 apps packages db scripts deploy package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .gitattributes
set -euo pipefail
KOK=/opt/akademi; ARSIV=/tmp/akademi-6844a52.tar; YEDEK=$KOK/yedek-once-moduler; ENVD=$KOK/.env.production
COMPOSE=$KOK/deploy/docker/compose.prod.yaml
DC="docker compose -f $COMPOSE --env-file $ENVD"
B=https://online.yapozelders.com
psql_mig() { docker exec -i akademi-db psql -v ON_ERROR_STOP=1 -U akademi_migrate -d akademi "$@"; }
kod() { curl -s -o /dev/null -m 10 -w '%{http_code}' "$@" || true; }
surum() { psql_mig -Atc "select surum from public.sema_gecmisi order by surum desc limit 1" </dev/null; }
sayilar() { psql_mig -Atc "select 'kullanici',count(*) from kimlik.kullanici union all select 'ogrenci',count(*) from kisi.ogrenci_profili union all select 'randevu',count(*) from ders.randevu union all select 'odeme',count(*) from paket.odeme union all select 'hak_defteri',count(*) from paket.hak_defteri union all select 'bildirim',count(*) from bildirim.bildirim order by 1" </dev/null; }
kapsayicilar() { docker ps -a --filter name=akademi- --format '{{.Names}}\t{{.Status}}\t{{.Image}}'; }

kontrol() {
  df -h / | tail -1; free -m | sed -n 2p; kapsayicilar; echo "migrasyon: $(surum)"; sayilar
  ls -l "$ARSIV"; echo "site: $(kod -H 'Accept: text/html' $B/takvim)"
  # Yeni IP sınırı gerçek istemci IP'sine dayanır: oturumlar vekil (iç ağ) adresiyle kayıtlıysa herkes tek IP sayılır.
  echo "son oturumlarda iç ağ adresi / toplam (iç ağ 0 beklenir):"
  psql_mig -Atc "select count(*) filter (where ip::text ~ '^(10\.|127\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'), count(*) from (select ip from kimlik.oturum where ip is not null order by olusma_at desc limit 50) x" </dev/null
  G=$(mktemp -d); tar -xf "$ARSIV" -C "$G"; echo "compose farkı (boş beklenir):"
  diff --strip-trailing-cr "$COMPOSE" "$G/deploy/docker/compose.prod.yaml" | grep '^[<>]' | cut -c1-110 || true; rm -rf "$G"
}
yedek() {
  [ "$(surum | cut -c1-4)" = 0040 ] || { echo "veritabanı 0040 değil, DUR"; exit 1; }
  mkdir -p "$YEDEK"; chmod 700 "$YEDEK"; umask 077
  d="$YEDEK/akademi-0040-$(date -u +%Y%m%d-%H%M%S).dump"
  docker exec akademi-db pg_dump -U akademi_migrate -d akademi -Fc > "$d"; test -s "$d"
  (cd "$YEDEK" && sha256sum "$(basename "$d")" > "$d.sha256"); ls -l "$d"
  echo "içerik satırı: $(docker exec -i akademi-db pg_restore -l < "$d" | wc -l)"
  sayilar > "$YEDEK/sayilar.txt"; cp -n "$COMPOSE" "$YEDEK/compose.prod.yaml"; cp -n "$ENVD" "$YEDEK/env.production"
  docker image inspect akademi-api:once-moduler >/dev/null 2>&1 || docker tag "$(docker inspect -f '{{.Image}}' akademi-api)" akademi-api:once-moduler
  docker image inspect akademi-web:once-moduler >/dev/null 2>&1 || docker tag "$(docker inspect -f '{{.Image}}' akademi-web)" akademi-web:once-moduler
  docker images --format '{{.Repository}}:{{.Tag}}\t{{.ID}}' | grep once-moduler
}
derle() {
  test -s "$ARSIV"; test -s "$YEDEK/sayilar.txt" || { echo "önce yedek"; exit 1; }
  docker image inspect akademi-api:once-moduler akademi-web:once-moduler >/dev/null
  G=$(mktemp -d); tar -xf "$ARSIV" -C "$G"; E="$YEDEK/kod-eski"; mkdir -p "$E"
  for d in apps packages db scripts; do [ -e "$E/$d" ] || mv "$KOK/$d" "$E/$d"; rm -rf "${KOK:?}/$d"; cp -a "$G/$d" "$KOK/$d"; done
  cp -a "$G/deploy/." "$KOK/deploy/"; for f in package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json; do cp -a "$G/$f" "$KOK/$f"; done; rm -rf "$G"
  $DC build api web; df -h / | tail -1
  # Çalışan siteye dokunmadan yeni imaj denetlenir.
  echo "modül sayısı (16): $(docker run --rm --network none --entrypoint sh akademi-api:uretim -c 'ls src/moduller | wc -l')"
}
saglik() {
  for i in $(seq 1 30); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' akademi-api 2>/dev/null)" = healthy ] && [ "$(kod -H 'Accept: text/html' $B/takvim)" = 200 ] && { echo "api sağlıklı, site 200"; return 0; }
    sleep 2
  done
  docker logs --tail 30 akademi-api 2>&1 | cut -c1-300; return 1
}
uygula() {
  docker image inspect akademi-api:once-moduler akademi-web:once-moduler >/dev/null; $DC config -q
  [ "$(docker run --rm --network none --entrypoint sh akademi-api:uretim -c 'ls src/moduller | wc -l')" = 16 ] || { echo "yeni imaj yok, önce derle"; exit 1; }
  BAS=$(date +%s)
  if $DC up -d --no-build --no-deps api worker web && saglik; then echo "kesinti en çok $(( $(date +%s) - BAS )) sn"
  else echo "BAŞARISIZ, eski sürüme dönülüyor"; geri; exit 1; fi
}
dogrula() {
  echo "migrasyon: $(surum)"; sayilar | diff "$YEDEK/sayilar.txt" - && echo "satır sayıları aynı"; kapsayicilar
  echo "takvim (200): $(kod -H 'Accept: text/html' $B/takvim)  oturum/ben (401): $(kod $B/oturum/ben)  saglik (404): $(kod $B/saglik)  sw (200): $(kod $B/sw.js)"
  printf 'web kabuğu ilkesi: '; curl -sI -m 10 -H 'Accept: text/html' $B/takvim | grep -i '^content-security-policy' | cut -c1-90 || echo YOK
  printf 'yeni metin pakette (en az 1): '; docker exec akademi-web sh -c "grep -rl 'Ödemeyi onayla' /srv | wc -l"
  echo "modül sayısı (16): $(docker exec akademi-api sh -c 'ls src/moduller | wc -l')"
  for k in akademi-api akademi-worker; do docker exec $k node -e 'const e=process.env;console.log("push ayarı:",!!(e.VAPID_ACIK&&e.VAPID_GIZLI&&e.VAPID_ILETISIM))'; done
  for k in akademi-api akademi-worker; do docker logs --since 10m $k 2>&1 | grep -iE '"level":(50|60)|fatal' | cut -c1-300 || echo "$k: hata yok"; done
  docker logs --tail 5 akademi-worker 2>&1 | cut -c1-200; docker ps --filter name=yap- --format '{{.Names}}\t{{.Status}}'; df -h / | tail -1
}
# Veritabanı değişmedi: eski imajlar aynen çalışır.
geri() {
  docker tag akademi-api:once-moduler akademi-api:uretim; docker tag akademi-web:once-moduler akademi-web:uretim
  cp "$YEDEK/compose.prod.yaml" "$COMPOSE"; $DC up -d --no-build --no-deps api worker web; saglik; echo "eski sürüm açıldı"
}
case "${1:-}" in kontrol|yedek|derle|uygula|dogrula|geri) "$1" ;; *) echo "kontrol|yedek|derle|uygula|dogrula|geri"; exit 2 ;; esac
