# Faz 2 dilim 1 raporu (çekirdek: paket tanımı, satış, ödeme, DEFINER hak yolu)

Tarih: 2026-11-22. Dal `faz-2-paket-odeme`. Tasarım: `ekip/faz2/01_gereksinim_tasarim.md`; kapı taslağı: `ekip/tartisma/faz2_qa-kapi-taslagi.md`; kararlar `kararlar/04` madde 34-41.

## Yapılan
- **Migrasyon 0021** (üç veritabanında uygulandı: `akademi_dev`, `akademi_test`, `akademi_test_qa`): `paket_tanimi` genişledi (branş, sürüm, pasif neden); yeni `paket.satis`, `paket.odeme`, `paket.finans_ayar`; durum geçişi tetikleyicileri; RLS (satış/ödeme okuma: finans/paket personeli, öğrenci kendisi, bağlı 18 altı veli; ekleme: `paket.duzenle`); iki **SECURITY DEFINER** işlev: `paket.odeme_onayla` (ödeme Başarılı + öğrenci paketi + tek `verildi` satırı, tek işlem) ve `paket.odeme_reddet` (hak yazılmaz). Aktör parametre değil `app.aktor_id`; yetki (`finans.duzenle`), durum ve dört göz işlev içinde de doğrulanır.
- **Delik kapatıldı:** 0015'in tür kilidi `verildi` içermiyordu; uygulama rolü `odeme_id`si uydurup doğrudan hak verebilirdi. 0021 listeye `verildi` ekledi. Uygulama rolü artık hiçbir hak üreten türü doğrudan yazamaz.
- **API:** `/paketler` (+ düzenle, pasifleştir), `/satislar`, `/odemeler/:id/onayla|reddet`, `/finans-ayarlari`. Satış, onay ve ret Idempotency-Key ister. İndirim ve ret yeniden doğrulama ister. İndirim tavanı (varsayılan %20) ve dört göz anahtarı `paket.finans_ayar` içinde; değişiklik denetime yazılır (eski/yeni değer, gerekçe).
- Denetim kaydına tutar, eşleştirme kodu, referans, not yazılmaz (kapı 9).

## Kapı maddeleri (dilim 1 payı)
P1 (çift hak: tekrar, 12 paralel onay), P2 (doğrudan yazma kilitleri), P3 (DEFINER içi yetki/dört göz/özellikler), P4 (dört göz, ayar kapatma denetimi), P5 (indirim yetki, gerekçe, tavan sınırı), P6 (başlangıç/bitiş) ve RLS testleri yeşil.

## Test sonuçları (ardışık, tek makine)
typecheck temiz; shared 203; api 601 geçti (pg.test.ts'in sahip rolle fikstürü düzeltilince; yeni `paket-pg.test.ts` 31); db:test 60/60 (0021 up/down dahil); tests/pg 139/141 (2 todo: B-9, B-10); güvenlik 13_matris dahil 381/382 (1 todo B-25). e2e ve web bu dilimde koşulmadı (arayüz değişmedi).

## Mevcut testlerde yapılan değişiklikler (bilinçli)
`tests/pg/01_yetki` DEFINER allowlist (yalnız iki işlev); `09_qa` QA-C1 iki işlevi tanır; `02_hak_defteri_yaris` ve `api/test/pg.test.ts` `verildi` fikstürünü sahip rolle yazar (DB tekilliği yol bağımsız); `13_matris` ve `db/test` 0021 eklendi.

## Karar ve sınırlar
- `paket_tanimi.brans_id` DB'de NULL izinli (Faz 1 fikstürleri); zorunluluk servis şemasında, `satis.brans_id` NOT NULL olduğundan branşsız tanım satılamaz. Ad tekilliği yalnız branşlı aktif tanımlarda.
- Dört göz anahtarını ve tavanı `ayar.duzenle` (Süper, Yönetici) + yeniden doğrulama değiştirir; Yönetici'nin dört gözü kapatabilmesi PLAN 3'teki "Ayarlar: Yönetici düzenle" satırından gelir. İstenirse yalnız Süper'e daraltılır (karar bekliyor değil, öneri).
- Bağımsız gözden geçirme (para/yetki) dilim 7'de, DEFINER işlevleri zorunlu kapsam. Bu rapor kendi kodumun sonucudur, bağımsız kanıt sayılmaz.
- Henüz yok: dekont yükleme ve Finans kuyruğu arayüzü (dilim 2), yer tutma (3), iade/düzeltme (4), öğrenci paneli ve sihirbaz (5), içe aktarım (6).
