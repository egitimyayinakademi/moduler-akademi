# Faz 3 dilim 3: Temel raporlar (ders ve tahsilat)

Tarih: 2026-11-27. Onay: kullanıcı (2026-11-27) Faz 3'ün devamını onayladı; plandaki "temel raporlar (günlük ders, tahsilat, bekleyen ödeme)" kalemi. Karar 16: ders raporu Süper/Yönetici/Planlama, finans raporu Süper/Yönetici/Finans.

## Ne yapıldı
- **API (yalnız GET, migrasyon yok):** `GET /rapor/ders` ve `GET /rapor/finans?bas=YYYY-MM-DD&bit=YYYY-MM-DD`. İzin `rapor.ders.goruntule` / `rapor.finans.goruntule` (rotada); satır görünürlüğü RLS'te (aktör işleminde okur). Aralık [bas, bit] uçlar dahil, Europe/Istanbul günü, en çok 92 gün; verilmezse bugün; yalnız biri verilirse tek gün. API yolu `/rapor` (SPA sayfası `/raporlar` ile çakışmasın diye ayrı); `vekil.ts` ve `Caddyfile.web` listelerine eklendi.
- **Ders raporu:** gün gün planlı (yayında), tamamlanan, iptal, yer tutan randevu; öğretmen kırılımı; aralıkta min katılımcı nedeniyle iptal edilen ders sayısı. Taslak dersler sayılmaz.
- **Tahsilat raporu:** onaylanan ödemelerin (karar günü) brüt toplamı, gün ve yöntem kırılımı; aralıktan bağımsız bekleyen ödeme (adet, tutar, en eski). **Tahsilat brüttür:** sonradan iade edilen ödeme de sayılır. **İade (22 Ara 2026):** aralıkta `tamamlandi` olan para iadeleri, tamamlanma gününe yazılır (ödemesi daha eski olabilir; açık talep sayılmaz); net = tahsilat - iade, eksi olabilir. Yöntem kırılımı brüt kalır. Bekleyen = bekleniyor, kontrol, eksik bilgi, tutar uyuşmazlığı, yanlış hesap.
- **Web ve mobil ayrı:** `apps/web/src/features/rapor/`. Web: tablo; mobil: satır listesi, tam genişlik segmentler. Grafik yok (rakam ve satır, sade). Ekran iki izinden biriyle açılır (`EkranTanimi.izin` artık liste de alır; biri yeter), sekmeler izne göredir.

## Güvenlik
- Salt okuma, yeni yazma yolu yok; denetim kaydı gerekmez. Öğrenci/öğretmen/destek ikisine de 403 (test). Planlama finansı, finans dersi göremez (test).
- Kişisel veri yok: yalnız toplamlar ve öğretmen adı (ders raporu yetkilisi zaten öğretmen listesini görür).

## Test
Gerçek PG `apps/api/test/rapor-pg.test.ts` 4/4 (yetki matrisi, süzgeç sınırları, ders sayımı ve iptal, onaylı/bekleyen tutarlar ve gün/yöntem kırılımı); web `rapor.test.tsx` (web ve mobil) ve `oturum.test.tsx` rapor izni; `pwa.test.ts` yol listesi eşitliği. Tam web 526/526.

## Açık / sonra
Öğretmen ders ücreti/hakediş, CSV dışa aktarım, öğrenci bazlı rapor ("kalan raporlar" Sürüm 1.1).
