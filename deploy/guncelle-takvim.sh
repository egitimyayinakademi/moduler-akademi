#!/usr/bin/env bash
# Akademi: 2a78083 -> b6a24a8, YALNIZ web imajı. Veritabanı, api ve worker'a dokunmaz.
set -euo pipefail
KOK=/opt/akademi; ARSIV=/tmp/akademi-b6a24a8.tar; ESKI=akademi-web:once-takvim
DC="docker compose -f $KOK/deploy/docker/compose.prod.yaml --env-file $KOK/.env.production"
B=https://online.yapozelders.com
kod() { curl -s -o /dev/null -m 10 -w '%{http_code}' "$@" || true; }
kontrol() {
  df -h / | tail -1; docker ps -a --filter name=akademi- --format '{{.Names}}\t{{.Status}}\t{{.Image}}'
  docker exec akademi-db psql -U akademi_migrate -d akademi -Atc "select surum from public.sema_gecmisi order by surum desc limit 1" </dev/null
  ls -l "$ARSIV"; echo "site: $(kod -H 'Accept: text/html' $B/takvim)"
}
derle() {
  test -s "$ARSIV"; docker image inspect $ESKI >/dev/null 2>&1 || docker tag "$(docker inspect -f '{{.Image}}' akademi-web)" $ESKI
  G=$(mktemp -d); tar -xf "$ARSIV" -C "$G"
  # Sunucu dosyası ile yeni kod arasında web dışında fark varsa dur.
  for d in packages db scripts apps/api; do diff -rq --strip-trailing-cr "$KOK/$d" "$G/$d" || { echo "WEB DIŞI FARK: $d, DUR"; rm -rf "$G"; exit 1; }; done
  mv "$KOK/apps/web" "$KOK/apps-web-eski-$(date -u +%s)"; cp -a "$G/apps/web" "$KOK/apps/web"; rm -rf "$G"
  $DC build web; df -h / | tail -1
}
uygula() {
  $DC up -d --no-build --no-deps web
  for i in $(seq 1 20); do [ "$(kod -H 'Accept: text/html' $B/takvim)" = 200 ] && { echo "site 200"; return 0; }; sleep 2; done
  echo "site açılmadı, geri dönülüyor"; geri; exit 1
}
dogrula() {
  docker ps --filter name=akademi- --format '{{.Names}}\t{{.Status}}\t{{.Image}}'
  echo "takvim html (200): $(kod -H 'Accept: text/html' $B/takvim)"; echo "oturum/ben (401): $(kod $B/oturum/ben)"; echo "saglik (404): $(kod $B/saglik)"
  printf 'yeni metin pakette (en az 1): '; docker exec akademi-web sh -c "grep -rl 'Dersi olmayan' /srv | wc -l" || true
  docker logs --tail 20 akademi-api 2>&1 | grep -iE '"level":(50|60)|fatal' || echo "api: hata yok"
}
geri() { docker tag $ESKI akademi-web:uretim; $DC up -d --no-build --no-deps web; echo "eski web açıldı"; }
case "${1:-}" in kontrol|derle|uygula|dogrula|geri) "$1" ;; *) echo "kontrol|derle|uygula|dogrula|geri"; exit 2 ;; esac
