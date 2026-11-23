#!/bin/bash
# E-posta kodu ayarlarını (SMTP_URL, EPOSTA_GONDEREN) sunucuda, terminalde girerek ortam dosyasına yazar.
# Parola SESSİZ sorulur; ekrana, günlüğe ve sohbete çıkmaz. SMTP_URL'yi bu betik kurar ve kullanıcı/parolayı kendisi
# yüzde kodlar (elle URL yazılmaz). Yalnız iki satıra dokunulur. Çalıştırma (kendi terminalinizden, -t şart):
#   ssh -t -i <anahtar> root@SUNUCU "bash /opt/akademi/deploy/docker/eposta-ayarla.sh"
# Ardından API yeniden oluşturulur (deploy/README.md "E-posta kodu").
set -euo pipefail
ENV="${ENV_DOSYASI:-/opt/akademi/.env.production}"
[ -f "$ENV" ] || { echo "Ortam dosyası yok: $ENV"; exit 1; }

# Yalnız [A-Za-z0-9._~-] kalır, gerisi %XX: URL'de ve compose ortam dosyasında ($ # boşluk tırnak) güvenli.
kodla() {
  local s="$1" i c out=""
  local LC_ALL=C
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in
      [A-Za-z0-9._~-]) out+="$c" ;;
      *) out+="$(printf '%%%02X' "'$c")" ;;
    esac
  done
  printf '%s' "$out"
}

echo "SMTP bilgileri. Köşeli parantez içi varsayılandır, boş bırakıp Enter'a basabilirsiniz."
read -r -p "SMTP sunucusu [demeter.alastyr.com]: " SUNUCU; SUNUCU="${SUNUCU:-demeter.alastyr.com}"
read -r -p "Port (465 = doğrudan TLS, 587 = STARTTLS) [465]: " PORT; PORT="${PORT:-465}"
read -r -p "Kullanıcı adı [bildirim@yapozelders.com]: " KULLANICI; KULLANICI="${KULLANICI:-bildirim@yapozelders.com}"
read -r -s -p "Parola (yazarken görünmez; tek satır yazın/yapıştırın): " PAROLA; echo
read -r -p "Gönderen [Akademi <bildirim@yapozelders.com>]: " GONDEREN; GONDEREN="${GONDEREN:-Akademi <bildirim@yapozelders.com>}"

# Doğrulama: yanlış girişte hiçbir şey yazılmaz.
case "$SUNUCU" in ''|*[!A-Za-z0-9.-]*) echo "HATA: sunucu adı geçersiz."; exit 1;; esac
case "$PORT" in 465) SEMA="smtps";; 587|2525) SEMA="smtp";; *) echo "HATA: port 465, 587 veya 2525 olmalı."; exit 1;; esac
[ -n "$KULLANICI" ] && [ -n "$PAROLA" ] || { echo "HATA: kullanıcı adı ve parola boş olamaz."; exit 1; }
case "$KULLANICI" in *@*.*) ;; *) echo "HATA: kullanıcı adı e-posta adresi olmalı."; exit 1;; esac
case "$GONDEREN" in *'$'*|*'#'*|*'"'*|*"'"*|*'`'*|*'\'*) echo "HATA: gönderende özel karakter var."; exit 1;; esac
[ "${#PAROLA}" -ge 6 ] || { echo "HATA: parola çok kısa görünüyor (yapıştırma başarısız olmuş olabilir). Hiçbir şey yazılmadı."; exit 1; }

SMTP="${SEMA}://$(kodla "$KULLANICI"):$(kodla "$PAROLA")@${SUNUCU}:${PORT}"

umask 077
GECICI="$(mktemp "$ENV.XXXXXX")"
trap 'rm -f "$GECICI"' EXIT
{ grep -v -E '^(SMTP_URL|EPOSTA_GONDEREN)=' "$ENV" || true; printf 'SMTP_URL=%s\n' "$SMTP"; printf 'EPOSTA_GONDEREN=%s\n' "$GONDEREN"; } > "$GECICI"
chmod 600 "$GECICI"
mv "$GECICI" "$ENV"
trap - EXIT

echo "Yazıldı. Dosya izni: $(stat -c %a "$ENV"). Kaydedilen (parola gizli):"
echo "  SMTP_URL=${SEMA}://$(kodla "$KULLANICI"):****@${SUNUCU}:${PORT}   (parola uzunluğu: ${#PAROLA})"
echo "  EPOSTA_GONDEREN=${GONDEREN}"
echo "Sonraki adım: API'yi yeniden başlatın (docker compose ... up -d api)."
