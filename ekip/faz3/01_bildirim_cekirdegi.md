# Faz 3 dilim 1: Bildirim çekirdeği (taslak, onay bekliyor)

Tarih: 2026-11-27. Dayanak: PLAN.md bölüm 8 ve 15, kararlar 14, 20, 40; `05_api_cati.md` (pg-boss + outbox ayrı worker). Durum: **yalnız tasarım; kod yok.**

## Neden bu dilim
Faz 3'ün tüm parçaları (hatırlatma, min katılımcı iptali, hak bitiş uyarısı, veli akışları, giriş kodu dışı kanallar) bir bildirim hattına dayanır. İyzico para akışıdır, veli alanı görünürlüğü kullanıcı kararı bekler (karar 09), SMS/WhatsApp sağlayıcısı henüz yok. Bu üçüne bağlı olmayan ve diğer her şeyin ön koşulu olan parça hattın kendisidir. Mevcut veri aktarımı (0025, `pg-ice-aktarim`) ile dosya çakışması yok.

## Kapsam (dilim 1)
1. **Outbox tablosu** `bildirim` (olay anahtarı, alıcı kullanıcı, yük JSON, kanal, durum: bekliyor/gonderildi/basarisiz/okundu, tekrar anahtarı `UNIQUE(olay_anahtari, alici, tekrar_anahtari)` ile "aynı olay için tekrar gönderilmez").
2. **Uygulama içi bildirim merkezi** (kanal `uygulama`): `GET /bildirimlerim`, `POST /bildirimlerim/:id/okundu`, okunmamış sayısı. Web ve mobil AYRI tasarlanır (web: üst çubukta zil + kenar çekmece; mobil: alt sekme + tam sayfa liste). Derin bağlantı: bildirim ilgili ekrana gider.
3. **Kanal adaptörü arayüzü** `KanalGonderici` (e-posta mevcut `eposta-saglayici.ts` ile uyumlu; WhatsApp/SMS yalnız sahte adaptör, gerçek sağlayıcı yok, API canlıda açılmaz kuralı korunur).
4. **Olay → alıcı kuralları** tek tabloda (kod içinde sabit liste, ayar değil): ilk sürümde yalnız `hak.bitiyor` (ayar `hak.bitis_bildirim_gun`) ve `ders.saati_degisti` olayları kablolanır; diğerleri dilim 2.
5. İzin: mevcut `bildirim` izin anahtarı (yönetim tarafı); kullanıcı yalnız kendi bildirimini görür (RLS + servis denetimi).

## Dışında (sonraki dilimler)
2 Worker + pg-boss: 24 sa / 1 sa hatırlatma, min katılımcı otomatik iptali (`min_katilimci.kontrol_saat`), süre sonu işi · 3 Gerçek kanallar (e-posta, SMS, WhatsApp) ve yedek kanala düşme · 4 iyzico · 5 Veli panelleri · 6 Temel raporlar.

## Migrasyon
Yeni dosya `0026_bildirim.up/down.sql` (0025'i veri aktarımı oturumu alıyor; birleştirmeden önce numara tekrar kontrol edilir). `db/grants/akademi_app.sql` ile birlikte, uygulanmış migrasyon değiştirilmez.

## Açık sorular (kullanıcıya)
- S1: Pilotta otomatik bildirim yok (karar 20). Dilim 1 yalnız uygulama içi bildirimi açar, dış kanal göndermez; bu karar 20 ile uyumlu mu?
- S2: Öğrenci ve öğretmen bildirimi alsın mı, yoksa ilk sürümde yalnız yönetim/personel mi?
- S3: pg-boss (PostgreSQL üzerinde kuyruk) yeni bağımlılık; kararda (05) zaten yazılı, dilim 2'de eklenecek. Onay yeterli.
