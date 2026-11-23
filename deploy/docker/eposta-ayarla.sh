#!/bin/bash
# E-posta kodu ayarlarını (SMTP_URL, EPOSTA_GONDEREN) sunucuda, terminalde SESSİZ girerek ortam dosyasına yazar.
# Değerler ekrana, günlüğe ve sohbete çıkmaz. Başka hiçbir satıra dokunulmaz. Çalıştırma (kendi terminalinizden, -t şart):
#   ssh -t -i <anahtar> root@SUNUCU "bash /opt/akademi/deploy/docker/eposta-ayarla.sh"
# Ardından API yeniden başlatılır (deploy/README.md "E-posta kodu").
set -euo pipefail
ENV="${ENV_DOSYASI:-/opt/akademi/.env.production}"
[ -f "$ENV" ] || { echo "Ortam dosyası yok: $ENV"; exit 1; }

echo "SMTP_URL örnekleri: smtp://kullanici:parola@sunucu:587 (STARTTLS) veya smtps://kullanici:parola@sunucu:465"
echo "Kullanıcı adı ve parolada özel karakter varsa yüzde kodlayın (@ -> %40, \$ -> %24, # -> %23). Yazarken ekranda görünmez."
read -r -s -p "SMTP_URL: " SMTP; echo
read -r -p "EPOSTA_GONDEREN (örn. Akademi <no-reply@yapozelders.com>): " GONDEREN

case "$SMTP" in smtp://*|smtps://*) ;; *) echo "HATA: SMTP_URL smtp:// veya smtps:// ile başlamalı."; exit 1;; esac
# Compose ortam dosyasında bu karakterler değeri bozar ($ değişken açılımı yapar, # açıklama başlatır).
case "$SMTP" in *'$'*|*' '*|*'#'*|*'"'*|*"'"*|*'`'*|*'\'*) echo "HATA: SMTP_URL'de \$ boşluk # tırnak ters-eğik çizgi yok; yüzde kodlayın."; exit 1;; esac
[ -n "$GONDEREN" ] || { echo "HATA: EPOSTA_GONDEREN boş."; exit 1; }
case "$GONDEREN" in *'$'*|*'#'*|*'"'*|*"'"*|*'`'*|*'\'*) echo "HATA: EPOSTA_GONDEREN'de özel karakter var."; exit 1;; esac

umask 077
GECICI="$(mktemp "$ENV.XXXXXX")"
trap 'rm -f "$GECICI"' EXIT
{ grep -v -E '^(SMTP_URL|EPOSTA_GONDEREN)=' "$ENV" || true; printf 'SMTP_URL=%s\n' "$SMTP"; printf 'EPOSTA_GONDEREN=%s\n' "$GONDEREN"; } > "$GECICI"
chmod 600 "$GECICI"
mv "$GECICI" "$ENV"
trap - EXIT

echo "Yazıldı. Dosya izni: $(stat -c %a "$ENV"). Değişken adları:"
sed 's/=.*//' "$ENV" | tr '\n' ' '; echo
echo "Sonraki adım: API'yi yeniden başlatın (docker compose ... up -d api)."
